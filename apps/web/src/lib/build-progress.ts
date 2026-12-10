import { and, auditLogs, db, desc, eq, projects, qaRuns, siteEnvironments, sites } from "@acfb/db";
import { stageTimes } from "./eta";
import type { ProjectStatus } from "@acfb/shared";
import { PROGRESS_STATES, type BuildProgressInfo } from "./build-progress-types";

export { PROGRESS_STATES, type BuildProgressInfo };

/** Reads progress for a project after design approval. Run inside the caller's DB context. */
export async function loadBuildProgress(projectId: string, status: ProjectStatus): Promise<BuildProgressInfo | null> {
  if (!PROGRESS_STATES.includes(status)) return null;
  const change = await db.query.auditLogs.findFirst({
    where: and(eq(auditLogs.entityId, projectId), eq(auditLogs.action, "project.status_changed")),
    orderBy: desc(auditLogs.createdAt),
  });
  const since = change && (change.after as { status?: string } | null)?.status === status ? change.createdAt.toISOString() : null;
  let step: string | null = null;
  let doneSteps: string[] = [];
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (site) {
    const envs = await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) });
    const staging = envs.find((e) => e.name === "staging");
    const live = envs.find((e) => e.name === "live");
    doneSteps = staging?.steps ?? [];
    step = (status === "launching" ? live?.currentStep : staging?.currentStep) ?? null;
  }
  if (status === "qa") {
    const run = await db.query.qaRuns.findFirst({ where: eq(qaRuns.projectId, projectId), orderBy: desc(qaRuns.createdAt) });
    if (run?.status === "running") step = run.currentStep ?? "Starting checks";
  }
  const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId), columns: { organizationId: true } });
  const expect = project ? (await stageTimes(project.organizationId)).build : undefined;
  return { since, step, doneSteps, expect };
}
