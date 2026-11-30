"use server";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, db, eq, siteEnvironments, sites, snapshots, writeAudit } from "@acfb/db";
import { decryptSecret } from "@acfb/shared/secret";
import { getAccessibleProject, requireAdmin } from "@/lib/session";
import { executeWorkflow, startWorkflow } from "@/lib/temporal";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function siteFor(projectId: string) {
  const u = await requireAdmin();
  const p = await getAccessibleProject(u, projectId);
  if (!p) throw new Error("Project not found");
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, p.id) });
  if (!site) throw new Error("This project has no site yet");
  const env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) });
  if (!env) throw new Error("No staging environment");
  return { u, p, site, env };
}

/**
 * One-click wp-admin login (Admins only, audited). Returns a one-time link valid for 60 seconds.
 * The token stays here: the worker only gets its hash and stores that in WordPress.
 */
export async function wpAdminLoginLink(projectId: string, envName: "staging" | "live" = "staging"): Promise<Result<{ url: string }>> {
  try {
    const { u, p, site } = await siteFor(projectId);
    const which = z.enum(["staging", "live"]).parse(envName);
    const env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, which)) });
    if (!env) return { ok: false, error: `No ${which} site yet` };
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await executeWorkflow("wpLoginWorkflow", `wplogin-${env.id}-${randomUUID()}`, { projectId: p.id, envName: which, tokenHash });
    await writeAudit(db, {
      organizationId: p.organizationId,
      actorType: "user",
      actorId: u.id,
      action: "site.wp_admin_login",
      entityType: "project",
      entityId: p.id,
      meta: { env: which, wpUser: site.wpAdminUser },
    });
    return { ok: true, url: `${env.url}/wp-login.php?acfb_login=${token}` };
  } catch (e) {
    return { ok: false, error: (e as Error).message.replace(/^.*?Error: /, "").slice(0, 300) };
  }
}

/** Reveals the WP admin password (Admins only; every reveal is audited). */
export async function revealWpPassword(projectId: string): Promise<Result<{ password: string }>> {
  try {
    const { u, p, site } = await siteFor(projectId);
    await writeAudit(db, { organizationId: p.organizationId, actorType: "user", actorId: u.id, action: "site.credentials_viewed", entityType: "project", entityId: p.id });
    return { ok: true, password: decryptSecret(site.wpAdminPasswordEnc) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function takeManualSnapshot(projectId: string, note?: string): Promise<Result> {
  try {
    const { u, p, env } = await siteFor(projectId);
    if (env.currentStep) return { ok: false, error: `The site is busy (${env.currentStep}). Try again in a moment.` };
    await startWorkflow("snapshotSiteWorkflow", `snapshot-${env.id}-${randomUUID()}`, {
      projectId: p.id,
      envId: env.id,
      actorId: u.id,
      note: z.string().trim().max(200).optional().parse(note) || "Manual snapshot",
    });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function restoreSiteSnapshot(projectId: string, snapshotId: string): Promise<Result> {
  try {
    const { u, p, env } = await siteFor(projectId);
    if (env.currentStep) return { ok: false, error: `The site is busy (${env.currentStep}). Try again in a moment.` };
    // A snapshot may belong to staging or live; restore it into its own environment.
    const snap = await db.query.snapshots.findFirst({ where: eq(snapshots.id, snapshotId) });
    const target = snap ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.id, snap.environmentId), eq(siteEnvironments.siteId, env.siteId)) }) : undefined;
    if (!snap || !target) return { ok: false, error: "Snapshot not found" };
    if (target.currentStep) return { ok: false, error: `The ${target.name} site is busy (${target.currentStep}).` };
    await startWorkflow("restoreSiteWorkflow", `restore-${target.id}-${randomUUID()}`, { projectId: p.id, envId: target.id, snapshotId: snap.id, actorId: u.id });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** After launch: copy staging (e.g. approved AI edits) to live. Live is snapshotted first. */
export async function publishToLive(projectId: string): Promise<Result> {
  try {
    const { u, p, env, site } = await siteFor(projectId);
    if (p.status !== "live") return { ok: false, error: "Launch the site first." };
    const live = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "live")) });
    if (!live) return { ok: false, error: "No live environment" };
    if (env.currentStep || live.currentStep) return { ok: false, error: "The site is busy. Try again in a moment." };
    await startWorkflow("publishSiteWorkflow", `publish-${live.id}-${randomUUID()}`, { projectId: p.id, actorId: u.id });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Unlock the live wp-admin for a while (minutes 15–120) or lock it again (0). Admins only, audited by the worker. */
export async function setLiveLock(projectId: string, minutes: number): Promise<Result<{ unlockedUntil: string | null }>> {
  try {
    const { u, p, site } = await siteFor(projectId);
    const m = z.number().int().min(0).max(120).parse(minutes);
    const live = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "live")) });
    if (!live) return { ok: false, error: "The site has no live version yet." };
    if (m > 0 && live.currentStep) return { ok: false, error: "Live is busy (publishing?). Try again in a moment." };
    const r = await executeWorkflow<{ unlockedUntil: string | null }>("liveLockWorkflow", `livelock-${live.id}-${randomUUID()}`, { projectId: p.id, minutes: m, actorId: u.id });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true, unlockedUntil: r.unlockedUntil };
  } catch (e) {
    return { ok: false, error: (e as Error).message.replace(/^.*?Error: /, "").slice(0, 300) };
  }
}

/** True when staging was changed in wp-admin after the last publish (edits, settings, plugin installs). */
export async function stagingHasUnpublishedEdits(projectId: string): Promise<Result<{ changed: boolean; changedAt: string | null; edits: string[] }>> {
  try {
    const { p, env, site } = await siteFor(projectId);
    const live = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "live")) });
    if (!live?.lastBuiltAt) return { ok: true, changed: false, changedAt: null, edits: [] };
    const r = await executeWorkflow<{ changedAt: number; edits: string[] }>("stagingChangedWorkflow", `stagingchanged-${env.id}-${randomUUID()}`, { projectId: p.id }, 45_000);
    const changed = r.changedAt * 1000 > live.lastBuiltAt.getTime();
    return { ok: true, changed, changedAt: changed ? new Date(r.changedAt * 1000).toISOString() : null, edits: changed ? r.edits : [] };
  } catch (e) {
    return { ok: false, error: (e as Error).message.slice(0, 200) };
  }
}

/** Update the plugins on staging (backup first, checked, then QA). Publish afterwards to put them live. */
export async function updateStagingPlugins(projectId: string): Promise<Result> {
  try {
    const { u, p, env, site } = await siteFor(projectId);
    const live = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "live")) });
    if (env.currentStep || live?.currentStep) return { ok: false, error: "The site is busy. Try again in a moment." };
    if (!["qa_failed", "ready_for_launch", "live"].includes(p.status)) return { ok: false, error: "Wait until the site is built and checked." };
    await startWorkflow("updatePluginsWorkflow", `plugins-${env.id}-${randomUUID()}`, { projectId: p.id, actorId: u.id });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Merges edits made in WP admin (staging and live) into the design now, so the preview and the
 * dashboard show them. This also runs automatically before every AI edit, rebuild and publish.
 */
export async function pullWordPressEdits(projectId: string): Promise<Result> {
  try {
    const { u, p, env, site } = await siteFor(projectId);
    const live = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "live")) });
    if (env.currentStep || live?.currentStep) return { ok: false, error: "The site is busy. Try again in a moment." };
    if (["building", "qa", "launching", "provisioning"].includes(p.status)) return { ok: false, error: "Wait until the current build step finishes." };
    await startWorkflow("wpSyncWorkflow", `wpsync-${p.id}-${randomUUID()}`, { projectId: p.id, actorId: u.id });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
