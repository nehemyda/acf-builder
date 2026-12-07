import { fileURLToPath } from "node:url";
import { Context } from "@temporalio/activity";
import { NativeConnection, Worker } from "@temporalio/worker";
import { TASK_QUEUE } from "@acfb/shared";
import * as activities from "./activities";
import { ensureOpsSchedule } from "./ops/start";

/**
 * Every activity heartbeats every 10s while it runs. Workflows set a
 * heartbeatTimeout, so if this worker dies (crash, or a dev restart) Temporal
 * retries the activity within ~40s instead of waiting for the full timeout.
 */
function withHeartbeat<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    const timer = setInterval(() => Context.current().heartbeat(), 10_000);
    try {
      return await fn(...args);
    } finally {
      clearInterval(timer);
    }
  };
}

const wrapped = Object.fromEntries(
  Object.entries(activities).map(([name, fn]) => [name, typeof fn === "function" ? withHeartbeat(fn as (...a: unknown[]) => Promise<unknown>) : fn]),
);

// A library's stray promise (e.g. Lighthouse polling a page that already closed) must not kill
// the whole worker: every in-flight project would stall until someone restarts it.
process.on("unhandledRejection", (reason) => {
  console.error("[worker] unhandled rejection (ignored):", reason instanceof Error ? reason.message : reason);
});

const connection = await NativeConnection.connect({ address: process.env.TEMPORAL_ADDRESS ?? "localhost:7233" });

const worker = await Worker.create({
  connection,
  namespace: process.env.TEMPORAL_NAMESPACE ?? "default",
  taskQueue: TASK_QUEUE,
  workflowsPath: fileURLToPath(new URL("./workflows.ts", import.meta.url)),
  activities: wrapped,
});

console.log(`✔ worker listening on task queue "${TASK_QUEUE}"`);
void ensureOpsSchedule();
await worker.run();
