import { and, auditLogs, db, desc, designs, eq } from "@acfb/db";
import { designSpeedFor } from "@acfb/db/settings";
import type { DesignProgressInfo } from "@/components/design-progress";
import { SPEED_INFO } from "./eta-shared";
import { buildTotal, stageTimes } from "./eta";

/** Progress for a project in design_generating. Run inside the caller's DB context. */
export async function loadDesignProgress(project: { id: string; organizationId: string }): Promise<DesignProgressInfo> {
  const [change, latest, { speed }, times] = await Promise.all([
    db.query.auditLogs.findFirst({
      where: and(eq(auditLogs.entityId, project.id), eq(auditLogs.action, "project.status_changed")),
      orderBy: desc(auditLogs.createdAt),
    }),
    db.query.designs.findFirst({
      where: eq(designs.projectId, project.id),
      orderBy: desc(designs.version),
      columns: { status: true, source: true, screenshots: true, selfReview: true, createdAt: true },
    }),
    designSpeedFor(project.id),
    stageTimes(project.organizationId),
  ]);
  const since = change && (change.after as { status?: string } | null)?.status === "design_generating" ? change.createdAt : null;
  // The latest design row belongs to this run only if it was created after the run started.
  const current = latest && (!since || latest.createdAt >= since) ? latest : undefined;
  // Client-driven revisions skip the AI review (the client's comments are the review): time them like Fast.
  const review = speed !== "fast" && current?.source !== "ai_revision";
  const step: DesignProgressInfo["step"] =
    !current || current.status === "generating" ? "writing" : !current.screenshots ? "photos" : review && !current.selfReview ? "review" : "finishing";
  return {
    since: since?.toISOString() ?? null,
    step,
    review,
    expect: review ? times.design[speed] : times.design.fast,
    buildExpect: buildTotal(times),
    speedLabel: SPEED_INFO[speed].label,
  };
}
