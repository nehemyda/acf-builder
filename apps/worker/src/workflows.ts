/**
 * Temporal workflows. Deterministic code only — no Node APIs, no DB, no network.
 * Side effects live in activities.ts.
 */
import * as wf from "@temporalio/workflow";
import {
  checkTransition,
  TERMINAL_STATUSES,
  type ProjectStatus,
  type TransitionRequest,
} from "@acfb/shared/workflow";
import type * as activities from "./activities";

const { loadProject, applyTransition } = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "30 seconds",
  retry: { maximumAttempts: 5 },
});

export const transitionUpdate = wf.defineUpdate<ProjectStatus, [TransitionRequest]>("transition");
export const statusQuery = wf.defineQuery<ProjectStatus>("status");

/**
 * One long-running workflow per project (docs/02-workflow.md).
 * It is the only writer of projects.status.
 * Phase 2+ will start child workflows (design, build, QA) from here.
 */
export async function projectWorkflow({ projectId }: { projectId: string }): Promise<ProjectStatus> {
  const initial = await loadProject(projectId);
  let status: ProjectStatus = initial.status;
  let previous: ProjectStatus | null = initial.previousStatus;
  let busy = false;

  wf.setHandler(statusQuery, () => status);

  wf.setHandler(
    transitionUpdate,
    async (req) => {
      // Serialize transitions: one at a time, in arrival order.
      await wf.condition(() => !busy);
      busy = true;
      try {
        const err = checkTransition(status, req, previous);
        if (err) throw wf.ApplicationFailure.nonRetryable(err, "InvalidTransition");
        const from = status;
        await applyTransition({ projectId, from, req });
        if (req.to === "on_hold") previous = from;
        else if (from === "on_hold") previous = null;
        status = req.to;
        return status;
      } finally {
        busy = false;
      }
    },
    {
      // Reject bad requests before they are written to history.
      validator: (req) => {
        const err = checkTransition(status, req, previous);
        if (err) throw new Error(err);
      },
    },
  );

  await wf.condition(() => TERMINAL_STATUSES.includes(status) && !busy);
  await wf.condition(wf.allHandlersFinished);
  return status;
}
