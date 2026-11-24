import { and, auditLogs, db, deployments, desc, eq, siteEnvironments, sites, snapshots, sql } from "@acfb/db";
import { isAdmin, type ProjectStatus, type Role } from "@acfb/shared";
import { SiteControls } from "./site-controls";

const SITE_STATES: ProjectStatus[] = ["provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "live"];

/** WordPress site status, credentials, deployments and snapshots (admin project page). */
export async function SiteCard({ project, role }: { project: { id: string; status: ProjectStatus }; role: Role }) {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, project.id) });
  if (!site && !SITE_STATES.includes(project.status)) return null;
  const env = site ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) }) : undefined;
  const deps = env ? await db.select().from(deployments).where(eq(deployments.environmentId, env.id)).orderBy(desc(deployments.createdAt)).limit(5) : [];
  const snaps = env ? await db.select().from(snapshots).where(eq(snapshots.environmentId, env.id)).orderBy(desc(snapshots.createdAt)).limit(15) : [];
  const lastFail = project.status === "build_failed"
    ? await db.query.auditLogs.findFirst({ where: and(eq(auditLogs.entityId, project.id), eq(auditLogs.action, "project.status_changed"), sql`${auditLogs.after}->>'status' = 'build_failed'`), orderBy: desc(auditLogs.createdAt) })
    : undefined;

  return (
    <SiteControls
      projectId={project.id}
      status={project.status}
      admin={isAdmin(role)}
      failure={(lastFail?.meta as { error?: string } | null)?.error ?? null}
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
      deployments={deps.map((d) => ({ id: d.id, status: d.status, trigger: d.trigger, error: d.error, toCommit: d.toCommit, createdAt: d.createdAt.toISOString() }))}
      snapshots={snaps.map((s) => ({ id: s.id, reason: s.reason, note: s.note, themeCommit: s.themeCommit, sizeBytes: s.sizeBytes, createdAt: s.createdAt.toISOString() }))}
    />
  );
}
