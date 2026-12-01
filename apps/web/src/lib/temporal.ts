import "server-only";
import { Client, Connection, WorkflowNotFoundError } from "@temporalio/client";
import { projectWorkflowId, TASK_QUEUE, type ProjectStatus, type TransitionRequest } from "@acfb/shared";

const g = globalThis as unknown as { __acfbTemporal?: Promise<Client> };

function getClient(): Promise<Client> {
  g.__acfbTemporal ??= Connection.connect({ address: process.env.TEMPORAL_ADDRESS ?? "localhost:7233" }).then(
    (connection) => new Client({ connection, namespace: process.env.TEMPORAL_NAMESPACE ?? "default" }),
  );
  return g.__acfbTemporal;
}

export async function startProjectWorkflow(projectId: string) {
  const client = await getClient();
  await client.workflow.start("projectWorkflow", {
    taskQueue: TASK_QUEUE,
    workflowId: projectWorkflowId(projectId),
    args: [{ projectId }],
    // A closed run (e.g. terminated for an upgrade) may be restarted; a running one is rejected.
    workflowIdReusePolicy: "ALLOW_DUPLICATE",
  });
}

const TIMEOUT_MS = 20_000;

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error("The workflow engine did not respond. Is the worker running? (pnpm dev)")),
        TIMEOUT_MS,
      ),
    ),
  ]);
}

/**
 * The only way the app changes a project's status: a Temporal Update on the
 * project's workflow. The workflow validates, writes status + audit log, and notifies.
 */
export async function transitionProject(projectId: string, req: TransitionRequest): Promise<ProjectStatus> {
  const client = await getClient();
  const run = () => client.workflow.getHandle(projectWorkflowId(projectId)).executeUpdate<ProjectStatus, [TransitionRequest]>("transition", { args: [req] });
  try {
    return await withTimeout(run());
  } catch (err) {
    // Workflow missing (e.g. Temporal dev DB reset) → start it, then retry once.
    if (err instanceof WorkflowNotFoundError || (err as Error)?.name === "WorkflowNotFoundError") {
      await startProjectWorkflow(projectId);
      return await withTimeout(run());
    }
    throw unwrapTemporalError(err);
  }
}

/** Surfaces the validator's message instead of Temporal's wrapper text. */
function unwrapTemporalError(err: unknown): Error {
  let e = err as { message?: string; cause?: unknown } | undefined;
  let msg = e?.message ?? "Unknown workflow error";
  while (e?.cause) {
    e = e.cause as typeof e;
    if (e?.message) msg = e.message;
  }
  return new Error(msg);
}

/** Starts a one-off workflow (snapshot / restore) on the main task queue. */
export async function startWorkflow(type: string, workflowId: string, arg: unknown) {
  const client = await getClient();
  await client.workflow.start(type, { taskQueue: TASK_QUEUE, workflowId, args: [arg] });
}

/** Sends an email through the worker (which owns SMTP). Fire-and-forget. */
export async function sendEmail(mail: { to: string; subject: string; text: string }) {
  await startWorkflow("sendEmailWorkflow", `email-${crypto.randomUUID()}`, mail);
}

/** Runs a short workflow and waits for its result (for quick, user-facing steps only). */
export async function executeWorkflow<T>(type: string, workflowId: string, arg: unknown, timeoutMs = 30_000): Promise<T> {
  const client = await getClient();
  const handle = await client.workflow.start(type, { taskQueue: TASK_QUEUE, workflowId, args: [arg], workflowExecutionTimeout: timeoutMs });
  return (await handle.result()) as T;
}

export async function signalWorkflow(workflowId: string, signal: string, arg: unknown) {
  const client = await getClient();
  await client.workflow.getHandle(workflowId).signal(signal, arg);
}

/** Health: is Temporal reachable, and is at least one worker polling our task queue? */
export async function temporalHealth(): Promise<{ ok: boolean; workers: number; error?: string }> {
  try {
    const client = await getClient();
    const res = await client.workflowService.describeTaskQueue({
      namespace: process.env.TEMPORAL_NAMESPACE ?? "default",
      taskQueue: { name: TASK_QUEUE },
      taskQueueType: 1, // workflow task queue
    });
    const workers = res.pollers?.length ?? 0;
    return { ok: workers > 0, workers, error: workers ? undefined : "No worker is polling — run pnpm dev" };
  } catch (e) {
    return { ok: false, workers: 0, error: (e as Error).message.slice(0, 120) };
  }
}
