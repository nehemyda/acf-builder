/**
 * Site guards: the mu-plugins every site carries (one-click login + lock) and the live lock.
 *
 * Live is read-only in wp-admin (wordpress/mu-plugins/acfb-lock.php): changes are made on staging
 * (AI chat, Edit content, staging wp-admin) and published. ACFB_ENV in wp-config.php tells the
 * plugin which site it is; it lives outside the database and wp-content, so publish/restore never
 * copy it across. An Admin can unlock live for a short time; publish locks it again.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, db, eq, projects, siteEnvironments, sites, writeAudit } from "@acfb/db";
import { docker, wp } from "./exec";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const MU_DIR = "/var/www/html/wp-content/mu-plugins";
const MU_PLUGINS = ["acfb-login.php", "acfb-lock.php"];

/** Writes the mu-plugins and ACFB_ENV into one container. Idempotent; safe to run any time. */
export async function installGuards(container: string, envName: "staging" | "live"): Promise<void> {
  for (const f of MU_PLUGINS) {
    await docker(["exec", "-i", "-u", "www-data", container, "sh", "-c", `mkdir -p ${MU_DIR} && cat > ${MU_DIR}/${f}`], {
      input: readFileSync(path.join(ROOT, "wordpress", "mu-plugins", f)),
      timeoutMs: 20_000,
    });
  }
  await wp(container, ["config", "set", "ACFB_ENV", envName, "--type=constant"], { timeoutMs: 20_000 });
}

/** Locks live again (after publish / restore): drops any unlock left in the copied database. */
export async function relockLive(env: { id: string; containerName: string }): Promise<void> {
  await installGuards(env.containerName, "live");
  await wp(env.containerName, ["option", "delete", "acfb_unlock_until"]).catch(() => undefined);
  await db.update(siteEnvironments).set({ unlockedUntil: null }).where(eq(siteEnvironments.id, env.id));
}

/** Admin unlock (minutes > 0, max 120) or lock now (0) of the live wp-admin. Audited. */
export async function setLiveLock(input: { projectId: string; minutes: number; actorId: string | null }): Promise<{ unlockedUntil: string | null }> {
  const project = await db.query.projects.findFirst({ where: eq(projects.id, input.projectId) });
  const site = project ? await db.query.sites.findFirst({ where: eq(sites.projectId, project.id) }) : undefined;
  const live = site ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "live")) }) : undefined;
  if (!project || !live) throw new Error("This site has no live version yet");

  await installGuards(live.containerName, "live");
  const minutes = Math.max(0, Math.min(120, Math.round(input.minutes)));
  const until = minutes > 0 ? new Date(Date.now() + minutes * 60_000) : null;
  if (until) await wp(live.containerName, ["option", "update", "acfb_unlock_until", String(Math.floor(until.getTime() / 1000))]);
  else await wp(live.containerName, ["option", "delete", "acfb_unlock_until"]).catch(() => undefined);
  await db.update(siteEnvironments).set({ unlockedUntil: until }).where(eq(siteEnvironments.id, live.id));
  await writeAudit(db, {
    organizationId: project.organizationId,
    actorType: input.actorId ? "user" : "system",
    actorId: input.actorId,
    action: until ? "site.live_unlocked" : "site.live_locked",
    entityType: "project",
    entityId: project.id,
    meta: until ? { minutes, until: until.toISOString() } : undefined,
  });
  return { unlockedUntil: until?.toISOString() ?? null };
}

/** Puts the guards on every environment of a project (rollout for sites built before the lock). */
export async function ensureSiteGuards({ projectId }: { projectId: string }): Promise<{ envs: string[] }> {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (!site) return { envs: [] };
  const envs = await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) });
  const done: string[] = [];
  for (const e of envs) {
    if (!e.steps.includes("wp_install")) continue;
    await installGuards(e.containerName, e.name);
    done.push(e.name);
  }
  return { envs: done };
}

/** When staging was last changed in wp-admin (unix seconds, 0 = never), recorded by acfb-lock.php. */
export async function stagingChangedAt({ projectId }: { projectId: string }): Promise<{ changedAt: number }> {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  const staging = site ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) }) : undefined;
  if (!staging) return { changedAt: 0 };
  const { stdout } = await wp(staging.containerName, ["option", "get", "acfb_changed_at"], { timeoutMs: 15_000 }).catch(() => ({ stdout: "0" }));
  return { changedAt: Number.parseInt(stdout.trim(), 10) || 0 };
}

/** Marks staging as changed (a restore or other platform step that live doesn't have yet). */
export async function markStagingChanged(container: string): Promise<void> {
  await wp(container, ["option", "update", "acfb_changed_at", String(Math.floor(Date.now() / 1000)), "--autoload=no"]).catch(() => undefined);
}
