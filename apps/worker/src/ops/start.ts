/**
 * Starts ops-agent workflows from activities (no change to ProjectWorkflow, so in-flight runs are
 * untouched) and keeps the daily digest schedule registered.
 */
import { Client, Connection, ScheduleAlreadyRunning, WorkflowExecutionAlreadyStartedError } from "@temporalio/client";
import { db, designs, eq, type projects } from "@acfb/db";
import { TASK_QUEUE, type ProjectStatus, type TransitionRequest } from "@acfb/shared";

let client: Promise<Client> | null = null;
function temporal(): Promise<Client> {
  client ??= Connection.connect({ address: process.env.TEMPORAL_ADDRESS ?? "localhost:7233" }).then(
    (connection) => new Client({ connection, namespace: process.env.TEMPORAL_NAMESPACE ?? "default" }),
  );
  return client;
}

export interface TriageInput {
  projectId: string;
  /** The status-change audit row: one incident per failure. */
  triggerId: string;
  kind: "design" | "build" | "qa" | "fallback";
  error: string | null;
  designId: string | null;
  meta: Record<string, unknown>;
}

const FAILED: Partial<Record<ProjectStatus, TriageInput["kind"]>> = { design_failed: "design", build_failed: "build", qa_failed: "qa" };

export function opsEnabled(): boolean {
  return process.env.OPS_AGENT !== "off";
}

/** Called after every status change. Never throws. */
export async function maybeStartOpsTriage(project: typeof projects.$inferSelect, from: ProjectStatus, req: TransitionRequest, triggerId: string) {
  if (!opsEnabled() || !triggerId) return;
  try {
    const meta = (req.meta ?? {}) as Record<string, unknown>;
    let kind = FAILED[req.to];
    let designId = typeof meta.designId === "string" ? meta.designId : null;
    // A design that reached review as the plain starter design (AI failed) is a weak result worth explaining.
    if (!kind && from === "design_generating" && ["design_internal_review", "design_client_review"].includes(req.to)) {
      designId ??= project.currentDesignId;
      const d = designId ? await db.query.designs.findFirst({ where: eq(designs.id, designId), columns: { source: true } }) : undefined;
      if (d?.source === "starter" && meta.usedAi !== false) kind = "fallback";
    }
    if (!kind) return;
    const input: TriageInput = {
      projectId: project.id,
      triggerId,
      kind,
      error: req.reason ?? (typeof meta.error === "string" ? meta.error : null),
      designId,
      meta,
    };
    await (await temporal()).workflow.start("opsTriageWorkflow", { taskQueue: TASK_QUEUE, workflowId: `ops-triage-${triggerId}`, args: [input] });
  } catch (e) {
    if (e instanceof WorkflowExecutionAlreadyStartedError) return;
    console.warn("[ops] could not start triage:", (e as Error).message);
  }
}

/** Registers the daily digest (07:00 UTC) once. Safe to call on every worker start. */
export async function ensureOpsSchedule() {
  if (!opsEnabled()) return;
  try {
    const c = await temporal();
    await c.schedule.create({
      scheduleId: "ops-daily-digest",
      spec: { cronExpressions: [process.env.OPS_DIGEST_CRON ?? "0 7 * * *"] },
      action: { type: "startWorkflow", workflowType: "opsDigestWorkflow", taskQueue: TASK_QUEUE, args: [{}] },
    });
    console.log("[ops] daily digest scheduled");
  } catch (e) {
    if (e instanceof ScheduleAlreadyRunning) return;
    console.warn("[ops] could not schedule the daily digest:", (e as Error).message);
  }
}
