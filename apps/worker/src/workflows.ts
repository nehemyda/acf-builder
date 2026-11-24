/**
 * Temporal workflows. Deterministic code only — no Node APIs, no DB, no network.
 * Side effects live in activities.ts / design-activities.ts.
 */
import * as wf from "@temporalio/workflow";
import {
  checkTransition,
  TERMINAL_STATUSES,
  type ProjectStatus,
  type TransitionRequest,
} from "@acfb/shared/workflow";
import type * as activities from "./activities";
import type { CreateDesignResult, DesignMode } from "./design-activities";

const { loadProject, applyTransition } = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "30 seconds",
  retry: { maximumAttempts: 5 },
});

// Design generation creates rows and calls the AI — no automatic retries.
const { createDesignVersion } = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "15 minutes",
  retry: { maximumAttempts: 1 },
});
const { screenshotDesign, selfReviewDesign } = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "10 minutes",
  retry: { maximumAttempts: 2 },
});

export const transitionUpdate = wf.defineUpdate<ProjectStatus, [TransitionRequest]>("transition");
export const statusQuery = wf.defineQuery<ProjectStatus>("status");

/* ---------------- Design child workflow ---------------- */

export interface DesignJob {
  projectId: string;
  mode: DesignMode;
  instructions?: string;
  onlyPage?: string;
  actorId?: string | null;
}

/** Generate (or revise) → screenshot → AI self-review (≤2 loops). */
export async function designWorkflow(job: DesignJob): Promise<CreateDesignResult> {
  const res = await createDesignVersion(job);
  if (!res.ok) return res;
  try {
    await screenshotDesign({ designId: res.designId });
    // Self-review is skipped for client-driven revisions (the client's comments are the review).
    if (job.mode !== "revise") {
      for (let loop = 1; loop <= 2; loop++) {
        const r = await selfReviewDesign({ designId: res.designId, loop });
        if (!r.changed) break;
        await screenshotDesign({ designId: res.designId });
      }
    }
  } catch (e) {
    // Screenshots / review are best-effort; the design itself is ready.
    wf.log.warn("post-processing failed", { error: (e as Error).message });
  }
  return res;
}

/* ---------------- Project workflow ---------------- */

type Job = { kind: "system"; req: TransitionRequest } | { kind: "design"; job: DesignJob };

function designModeFor(from: ProjectStatus, lastMode: DesignMode | null): DesignMode {
  if (from === "design_internal_review") return "regenerate";
  if (from === "design_revision") return "revise";
  // Retrying a failed run repeats what failed (e.g. a revision), not a full regenerate.
  if (from === "design_failed" && lastMode) return lastMode;
  return "new";
}

/**
 * One long-running workflow per project (docs/02-workflow.md).
 * It is the only writer of projects.status, and it runs the automatic steps
 * (design generation) between human decisions.
 */
export async function projectWorkflow({ projectId }: { projectId: string }): Promise<ProjectStatus> {
  const initial = await loadProject(projectId);
  let status: ProjectStatus = initial.status;
  let previous: ProjectStatus | null = initial.previousStatus;
  let busy = false;
  const queue: Job[] = [];
  let lastMode: DesignMode | null = null;

  wf.setHandler(statusQuery, () => status);

  async function transition(req: TransitionRequest): Promise<ProjectStatus> {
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

      // Automatic follow-ups.
      if (req.to === "approved") {
        queue.push({ kind: "system", req: { to: "design_generating", actorType: "system", actorId: null, actorRole: null, meta: { mode: "new" } } });
      } else if (req.to === "design_generating") {
        const meta = (req.meta ?? {}) as { instructions?: string; onlyPage?: string };
        queue.push({
          kind: "design",
          job: { projectId, mode: (lastMode = designModeFor(from, lastMode)), instructions: meta.instructions, onlyPage: meta.onlyPage, actorId: req.actorId },
        });
      }
      return status;
    } finally {
      busy = false;
    }
  }

  wf.setHandler(transitionUpdate, (req) => transition(req), {
    validator: (req) => {
      const err = checkTransition(status, req, previous);
      if (err) throw new Error(err);
    },
  });

  // Resume automatic work if the workflow (re)starts in an in-between state.
  if (status === "approved") {
    queue.push({ kind: "system", req: { to: "design_generating", actorType: "system", actorId: null, actorRole: null, meta: { mode: "new" } } });
  } else if (status === "design_generating") {
    queue.push({ kind: "design", job: { projectId, mode: "new", actorId: null } });
  }

  const done = () => TERMINAL_STATUSES.includes(status);
  while (true) {
    await wf.condition(() => queue.length > 0 || (done() && !busy));
    const job = queue.shift();
    if (!job) break;
    if (job.kind === "system") {
      await transition(job.req);
      continue;
    }
    const res = await wf.executeChild(designWorkflow, {
      args: [job.job],
      workflowId: `design-${projectId}-${wf.uuid4()}`,
    });
    // Only move on if nobody changed the status meanwhile (e.g. put on hold).
    if (status === "design_generating") {
      await transition(
        res.ok
          ? { to: "design_internal_review", actorType: "system", actorId: null, actorRole: null, meta: { designId: res.designId, usedAi: res.usedAi } }
          : { to: "design_failed", actorType: "system", actorId: null, actorRole: null, reason: res.error, meta: { error: res.error, designId: res.designId ?? null } },
      );
    }
  }

  await wf.condition(wf.allHandlersFinished);
  return status;
}
