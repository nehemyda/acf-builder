import { agentSessions, and, asc, auditLogs, db, deployments, desc, eq, gt, inArray, qaRuns, siteEnvironments, sites, snapshots, sql, user } from "@acfb/db";
import { isAdmin, type ProjectStatus, type Role } from "@acfb/shared";
import { loadBuildProgress } from "@/lib/build-progress";
import { SiteControls } from "./site-controls";

const SITE_STATES: ProjectStatus[] = ["provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "launching", "live"];

/** The live unlock time if it hasn't passed yet. */
function stillUnlocked(until: Date | null): string | null {
  return until && until.getTime() > Date.now() ? until.toISOString() : null;
}

/** WordPress site status (staging + live), credentials, deployments and snapshots (admin project page). */
export async function SiteCard({ project, role }: { project: { id: string; status: ProjectStatus }; role: Role }) {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, project.id) });
  if (!site && !SITE_STATES.includes(project.status)) return null;
  const envs = site ? await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) }) : [];
  const env = envs.find((e) => e.name === "staging");
  const live = envs.find((e) => e.name === "live");
  const deps = env ? await db.select().from(deployments).where(eq(deployments.environmentId, env.id)).orderBy(desc(deployments.createdAt)).limit(5) : [];
  const snaps = envs.length
    ? await db.select().from(snapshots).where(inArray(snapshots.environmentId, envs.map((e) => e.id))).orderBy(desc(snapshots.createdAt)).limit(20)
    : [];
  const lastFail =
    project.status === "build_failed" || project.status === "ready_for_launch"
      ? await db.query.auditLogs.findFirst({
          where: and(eq(auditLogs.entityId, project.id), eq(auditLogs.action, "project.status_changed")),
          orderBy: desc(auditLogs.createdAt),
        })
      : undefined;
  const failure =
    lastFail && ((lastFail.after as { status?: string })?.status === "build_failed" || (lastFail.before as { status?: string })?.status === "launching")
      ? ((lastFail.meta as { error?: string } | null)?.error ?? null)
      : null;
  // Missing-content placeholders from the latest QA run (warn before launch).
  const qa = await db.query.qaRuns.findFirst({ where: eq(qaRuns.projectId, project.id), orderBy: desc(qaRuns.createdAt) });
  const placeholders = qa?.checks.filter((c) => c.category === "content").reduce((n, c) => n + (c.value ?? 0), 0) ?? 0;
  void sql;
  const progress = await loadBuildProgress(project.id, project.status);
  // Plugins updated on staging after the last publish → live is behind even with the same design.
  const lastOf = (action: string) =>
    db.query.auditLogs.findFirst({ where: and(eq(auditLogs.entityId, project.id), eq(auditLogs.action, action)), orderBy: desc(auditLogs.createdAt) });
  const [pluginsAt, publishedOnly, launchedAt] = live ? await Promise.all([lastOf("site.plugins_updated"), lastOf("site.published"), lastOf("site.launched")]) : [undefined, undefined, undefined];
  const publishedAt = [publishedOnly, launchedAt].filter(Boolean).sort((a, b) => b!.createdAt.getTime() - a!.createdAt.getTime())[0];
  const pluginsPending = Boolean(
    pluginsAt && ((pluginsAt.after as { changes?: string[] } | null)?.changes?.length ?? 0) > 0 && (!publishedAt || pluginsAt.createdAt > publishedAt.createdAt),
  );

  const pending = live && env && project.status === "live" ? await pendingForPublish(project.id, env.id, publishedAt?.createdAt ?? null) : [];

  return (
    <SiteControls
      pending={pending}
      projectId={project.id}
      status={project.status}
      admin={isAdmin(role)}
      failure={failure}
      placeholders={placeholders}
      progress={progress}
      site={site ? { slug: site.slug, status: site.status, wpAdminUser: site.wpAdminUser, repo: site.gitRepoPath } : null}
      env={
        env
          ? {
              url: env.url,
              currentStep: env.currentStep,
              steps: env.steps,
              themeCommit: env.themeCommit,
              wpVersion: env.wpVersion,
              phpVersion: env.phpVersion,
              lastBuiltAt: env.lastBuiltAt?.toISOString() ?? null,
            }
          : null
      }
      live={
        live
          ? {
              url: live.url,
              currentStep: live.currentStep,
              lastBuiltAt: live.lastBuiltAt?.toISOString() ?? null,
              sameAsStaging: live.designId === env?.designId && !pluginsPending,
              pluginsPending,
              unlockedUntil: stillUnlocked(live.unlockedUntil),
            }
          : null
      }
      deployments={deps.map((d) => ({ id: d.id, status: d.status, trigger: d.trigger, error: d.error, toCommit: d.toCommit, createdAt: d.createdAt.toISOString() }))}
      snapshots={snaps.map((s) => ({
        id: s.id,
        env: envs.find((e) => e.id === s.environmentId)?.name ?? "staging",
        reason: s.reason,
        note: s.note,
        themeCommit: s.themeCommit,
        sizeBytes: s.sizeBytes,
        createdAt: s.createdAt.toISOString(),
      }))}
    />
  );
}

export interface PendingItem {
  label: string;
  detail?: string;
  by: string | null;
  at: string;
  warn?: boolean;
}

const PENDING_ACTIONS = ["agent.change_applied", "design.content_updated", "site.wp_edits_synced", "site.plugins_updated", "snapshot.restored"];

/** Everything recorded on staging since the last publish/launch: what "Publish" would take live. */
async function pendingForPublish(projectId: string, stagingId: string, since: Date | null): Promise<PendingItem[]> {
  const rows = await db
    .select({ a: auditLogs, by: user.name })
    .from(auditLogs)
    .leftJoin(user, eq(user.id, auditLogs.actorId))
    .where(and(eq(auditLogs.entityId, projectId), inArray(auditLogs.action, PENDING_ACTIONS), since ? gt(auditLogs.createdAt, since) : undefined))
    .orderBy(asc(auditLogs.createdAt))
    .limit(50);
  const items: PendingItem[] = [];
  for (const { a, by } of rows) {
    const after = (a.after ?? {}) as { request?: string; changes?: string[] };
    const at = a.createdAt.toISOString();
    if (a.action === "agent.change_applied") items.push({ label: "AI change", detail: `“${(after.request ?? "").slice(0, 140)}”`, by, at });
    else if (a.action === "design.content_updated") items.push({ label: "Content changes applied", by, at });
    else if (a.action === "site.wp_edits_synced" && after.changes?.length) items.push({ label: "WordPress edits merged", detail: after.changes.slice(0, 4).join("; "), by, at });
    else if (a.action === "site.plugins_updated" && after.changes?.length) items.push({ label: "Plugins updated", detail: after.changes.join(", "), by, at });
    else if (a.action === "snapshot.restored") items.push({ label: "A backup was restored", by, at });
  }
  // AI changes still waiting for Keep/Undo are on staging too: publishing would take them as they are.
  const waiting = await db
    .select({ s: agentSessions, by: user.name })
    .from(agentSessions)
    .leftJoin(user, eq(user.id, agentSessions.requestedBy))
    .where(and(eq(agentSessions.projectId, projectId), eq(agentSessions.environmentId, stagingId), eq(agentSessions.status, "awaiting_approval")));
  for (const { s, by } of waiting) {
    items.push({ label: "AI change not kept or undone yet", detail: `“${s.request.slice(0, 140)}” — it will go live as it is. Keep or undo it first.`, by, at: s.createdAt.toISOString(), warn: true });
  }
  return items;
}
