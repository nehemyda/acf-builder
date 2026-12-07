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
  startToCloseTimeout: "25 minutes",
  heartbeatTimeout: "40 seconds",
  retry: { maximumAttempts: 1 },
});
const { fillDesignPhotos } = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "10 minutes",
  heartbeatTimeout: "40 seconds",
  retry: { maximumAttempts: 1 },
});
const { screenshotDesign, selfReviewDesign } = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "10 minutes",
  heartbeatTimeout: "40 seconds",
  retry: { maximumAttempts: 2 },
});

// Site steps: Docker / WP-CLI / Composer. Idempotent, so a couple of retries are safe.
const site = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "15 minutes",
  heartbeatTimeout: "40 seconds",
  retry: { maximumAttempts: 2, initialInterval: "5 seconds" },
});

// QA drives a browser + Lighthouse over every page; one attempt, generous timeout.
const qa = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "30 minutes",
  heartbeatTimeout: "40 seconds",
  retry: { maximumAttempts: 1 },
});

export const transitionUpdate = wf.defineUpdate<ProjectStatus, [TransitionRequest]>("transition");
export const statusQuery = wf.defineQuery<ProjectStatus>("status");

/* ---------------- Site workflows (Phase 3) ---------------- */

export type SiteResult = { ok: true; envId: string } | { ok: false; error: string };

function errText(e: unknown): string {
  let x = e as { message?: string; cause?: unknown } | undefined;
  let msg = x?.message ?? "Unknown error";
  while (x?.cause) {
    x = x.cause as typeof x;
    if (x?.message) msg = x.message;
  }
  return msg.slice(0, 1000);
}

/** Creates DB + container, installs WordPress and the plugin stack; snapshot "provisioned". */
export async function provisionSiteWorkflow({ projectId }: { projectId: string }): Promise<SiteResult> {
  try {
    const { envId } = await site.ensureSite({ projectId });
    await site.provisionEnvironment({ envId });
    await site.installPlugins({ envId });
    return { ok: true, envId };
  } catch (e) {
    await site.clearStep({ projectId }).catch(() => undefined);
    return { ok: false, error: errText(e) };
  }
}

/** Theme (git) → media + ACF content → smoke check; snapshots before (if rebuilding) and after. */
export async function buildSiteWorkflow({ projectId, envId, designId }: { projectId: string; envId: string; designId: string }): Promise<SiteResult> {
  const deploymentId = await site.startDeployment({ envId, designId, trigger: "build" });
  try {
    await site.takeSnapshot({ envId, reason: "pre_build", keepBusy: true });
    const { commit } = await site.deployTheme({ envId, designId });
    const content = await site.importContent({ envId, designId });
    await site.smokeCheck({ envId });
    await site.takeSnapshot({ envId, reason: "built", note: `Design build (${content.pages} pages, ${content.media} images)` });
    await site.finishDeployment({ deploymentId, ok: true, toCommit: commit });
    await site.setSiteStatus({ projectId, status: "ready" });
    return { ok: true, envId };
  } catch (e) {
    const error = errText(e);
    await site.finishDeployment({ deploymentId, ok: false, error });
    await site.clearStep({ projectId }).catch(() => undefined);
    await site.setSiteStatus({ projectId, status: "error" });
    return { ok: false, error };
  }
}

/** Safety snapshot of the current state, then restore the chosen snapshot. */
export async function restoreSiteWorkflow(input: { projectId: string; envId: string; snapshotId: string; actorId: string | null }): Promise<SiteResult> {
  try {
    await site.takeSnapshot({ envId: input.envId, reason: "pre_restore", actorId: input.actorId, note: "Automatic snapshot before restore", keepBusy: true });
    await site.restoreSnapshot({ snapshotId: input.snapshotId });
    await site.smokeCheck({ envId: input.envId });
    await site.auditSite({ projectId: input.projectId, action: "snapshot.restored", actorId: input.actorId, after: { snapshotId: input.snapshotId } });
    return { ok: true, envId: input.envId };
  } catch (e) {
    await site.clearStep({ projectId: input.projectId }).catch(() => undefined);
    return { ok: false, error: errText(e) };
  }
}

/** Manual snapshot from the admin UI. */
export async function snapshotSiteWorkflow(input: { projectId: string; envId: string; actorId: string | null; note?: string }): Promise<SiteResult> {
  try {
    await site.takeSnapshot({ envId: input.envId, reason: "manual", actorId: input.actorId, note: input.note });
    await site.auditSite({ projectId: input.projectId, action: "snapshot.created", actorId: input.actorId, after: { note: input.note ?? null } });
    return { ok: true, envId: input.envId };
  } catch (e) {
    return { ok: false, error: errText(e) };
  }
}

/* ---------------- QA (Phase 4) ---------------- */

export type QaResult = { ok: true; passed: boolean; runId: string; fail: number; warning: number } | { ok: false; error: string; runId?: string };

export async function qaWorkflow({ projectId, actorId }: { projectId: string; actorId: string | null }): Promise<QaResult> {
  let runId: string | undefined;
  try {
    ({ runId } = await qa.startQaRun({ projectId, actorId }));
    const r = await qa.runQaChecks({ runId });
    return { ok: true, passed: r.passed, runId, fail: r.summary.fail, warning: r.summary.warning };
  } catch (e) {
    const error = errText(e);
    if (runId) await qa.failQaRun({ runId, error });
    return { ok: false, error, runId };
  }
}

/* ---------------- Email (web app has no SMTP of its own) ---------------- */

const { sendEmail } = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "1 minute",
  retry: { maximumAttempts: 6, initialInterval: "5 seconds", backoffCoefficient: 2 },
});

export async function sendEmailWorkflow(mail: { to: string; subject: string; text: string }): Promise<void> {
  await sendEmail(mail);
}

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
    // Real photos for image placeholders (best effort: placeholders stay if none found).
    await fillDesignPhotos({ designId: res.designId }).catch(() => undefined);
    await screenshotDesign({ designId: res.designId });
    // Self-review is skipped for client-driven revisions (the client's comments are the review)
    // and for clones (the client's current site is the reference; the critic would redesign it).
    if (job.mode !== "revise" && !res.clone) {
      // One self-review loop: a second rarely found anything and doubled design time.
      // wf.patched keeps runs that started on the old 2-loop code deterministic on replay.
      const maxLoops = wf.patched("single-self-review-loop") ? 1 : 2;
      for (let loop = 1; loop <= maxLoops; loop++) {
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

/**
 * Runs a child workflow; if it fails outright (e.g. an activity timed out while the worker was
 * down), returns { ok: false, error } so the project moves to a *_failed status an Admin can
 * retry, instead of the whole project workflow failing and the project hanging mid-status.
 */
async function childOrFail<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (!wf.patched("child-failure-to-status")) throw e;
    let err = e as { message?: string; cause?: unknown } | undefined;
    let msg = err?.message ?? "Step failed";
    while (err?.cause) {
      err = err.cause as typeof err;
      if (err?.message) msg = err.message;
    }
    return { ok: false, error: msg } as T;
  }
}

/* ---------------- Project workflow ---------------- */

type Job = { kind: "system"; req: TransitionRequest } | { kind: "design"; job: DesignJob } | { kind: "provision" } | { kind: "build" } | { kind: "qa"; actorId: string | null } | { kind: "launch"; actorId: string | null };

const SYS = { actorType: "system", actorId: null, actorRole: null } as const;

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
  // Handlers are registered before the first await, so an update that arrives the
  // instant the workflow starts waits for the status to load instead of being rejected.
  let status: ProjectStatus = "draft";
  let previous: ProjectStatus | null = null;
  let loaded = false;
  let busy = false;
  const queue: Job[] = [];
  let lastMode: DesignMode | null = null;

  wf.setHandler(statusQuery, () => status);

  async function transition(req: TransitionRequest): Promise<ProjectStatus> {
    await wf.condition(() => loaded && !busy);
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
        const meta = (req.meta ?? {}) as { instructions?: string; onlyPage?: string; mode?: string };
        // "Apply content changes" (staff edited the CC form): update the current design in place.
        const contentUpdate = meta.mode === "content" && wf.patched("content-update-mode");
        queue.push({
          kind: "design",
          job: { projectId, mode: (lastMode = contentUpdate ? "content" : designModeFor(from, lastMode)), instructions: meta.instructions, onlyPage: meta.onlyPage, actorId: req.actorId },
        });
      } else if (req.to === "design_approved") {
        queue.push({ kind: "system", req: { to: "provisioning", ...SYS } });
      } else if (req.to === "provisioning") {
        queue.push({ kind: "provision" });
      } else if (req.to === "building") {
        queue.push({ kind: "build" });
      } else if (req.to === "qa") {
        queue.push({ kind: "qa", actorId: req.actorType === "user" ? req.actorId : null });
      } else if (req.to === "launching") {
        queue.push({ kind: "launch", actorId: req.actorType === "user" ? req.actorId : null });
      }
      return status;
    } finally {
      busy = false;
    }
  }

  wf.setHandler(transitionUpdate, (req) => transition(req), {
    validator: (req) => {
      if (!loaded) return; // checked again inside transition() once loaded
      const err = checkTransition(status, req, previous);
      if (err) throw new Error(err);
    },
  });

  const initial = await loadProject(projectId);
  status = initial.status;
  previous = initial.previousStatus;
  loaded = true;

  // Resume automatic work if the workflow (re)starts in an in-between state.
  if (status === "approved") {
    queue.push({ kind: "system", req: { to: "design_generating", actorType: "system", actorId: null, actorRole: null, meta: { mode: "new" } } });
  } else if (status === "design_generating") {
    queue.push({ kind: "design", job: { projectId, mode: "new", actorId: null } });
  } else if (status === "design_approved") {
    queue.push({ kind: "system", req: { to: "provisioning", ...SYS } });
  } else if (status === "provisioning") {
    queue.push({ kind: "provision" });
  } else if (status === "building") {
    queue.push({ kind: "build" });
  } else if (status === "qa") {
    queue.push({ kind: "qa", actorId: null });
  } else if (status === "launching") {
    queue.push({ kind: "launch", actorId: null });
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
    if (job.kind === "provision") {
      const res = await childOrFail(() => wf.executeChild(provisionSiteWorkflow, { args: [{ projectId }], workflowId: `provision-${projectId}-${wf.uuid4()}` }));
      if (status === "provisioning") {
        await transition(res.ok ? { to: "building", ...SYS, meta: { envId: res.envId } } : { to: "build_failed", ...SYS, reason: res.error, meta: { error: res.error, step: "provisioning" } });
      }
      continue;
    }
    if (job.kind === "launch") {
      const res = await childOrFail(() => wf.executeChild(launchSiteWorkflow, { args: [{ projectId, actorId: job.actorId }], workflowId: `launch-${projectId}-${wf.uuid4()}` }));
      if (status === "launching") {
        await transition(res.ok ? { to: "live", ...SYS, meta: { liveEnvId: res.envId } } : { to: "ready_for_launch", ...SYS, reason: res.error, meta: { error: res.error } });
      }
      continue;
    }
    if (job.kind === "qa") {
      const res = await childOrFail(() => wf.executeChild(qaWorkflow, { args: [{ projectId, actorId: job.actorId }], workflowId: `qa-${projectId}-${wf.uuid4()}` }));
      if (status === "qa") {
        await transition(
          res.ok && res.passed
            ? { to: "ready_for_launch", ...SYS, meta: { qaRunId: res.runId, warnings: res.warning } }
            : { to: "qa_failed", ...SYS, reason: res.ok ? `${res.fail} check(s) failed` : res.error, meta: { qaRunId: res.runId ?? null, error: res.ok ? null : res.error } },
        );
      }
      continue;
    }
    if (job.kind === "build") {
      // Merge edits made in WP admin into the design before the build re-imports content.
      if (wf.patched("build-wp-sync")) {
        try {
          await site.syncWpEdits({ projectId, reason: "before rebuild" });
        } catch (e) {
          if (status === "building") await transition({ to: "build_failed", ...SYS, reason: errText(e), meta: { error: errText(e), step: "wp-sync" } });
          continue;
        }
      }
      const designId = await site.latestDesignForBuild({ projectId });
      const { envId } = await site.ensureSite({ projectId });
      const res = await childOrFail(() => wf.executeChild(buildSiteWorkflow, { args: [{ projectId, envId, designId }], workflowId: `build-${projectId}-${wf.uuid4()}` }));
      if (status === "building") {
        // QA (Phase 4) runs from the "qa" status.
        await transition(res.ok ? { to: "qa", ...SYS, meta: { envId, designId } } : { to: "build_failed", ...SYS, reason: res.error, meta: { error: res.error, step: "building" } });
      }
      continue;
    }
    const res = await childOrFail(() =>
      wf.executeChild(designWorkflow, {
        args: [job.job],
        workflowId: `design-${projectId}-${wf.uuid4()}`,
      }),
    );
    // Only move on if nobody changed the status meanwhile (e.g. put on hold).
    if (status === "design_generating") {
      await transition(
        res.ok
          ? { to: "design_internal_review", actorType: "system", actorId: null, actorRole: null, meta: { designId: res.designId, usedAi: res.usedAi } }
          : { to: "design_failed", actorType: "system", actorId: null, actorRole: null, reason: res.error, meta: { error: res.error, designId: res.designId ?? null } },
      );
      // "Keep my current website design": no design review — build WordPress straight away.
      if (res.ok && res.clone && (status as ProjectStatus) === "design_internal_review" && wf.patched("clone-direct-build")) {
        await transition({ to: "design_approved", actorType: "system", actorId: null, actorRole: null, meta: { designId: res.designId, clone: true } });
      }
    }
  }

  await wf.condition(wf.allHandlersFinished);
  return status;
}

/** Admin "Pull edits from WordPress": merge WP-admin edits into the design now (read-only for WP). */
export async function wpSyncWorkflow({ projectId, actorId }: { projectId: string; actorId: string | null }): Promise<{ changes: number; designId: string | null }> {
  const r = await site.syncWpEdits({ projectId, actorId, reason: "pulled by admin" });
  return { changes: r.changes.length, designId: r.designId };
}

/** Screenshot of a design comment's spot (pin + drawing marked), shown with the comment and sent to the AI. */
export async function commentShotWorkflow({ commentId }: { commentId: string }): Promise<{ ok: boolean; skipped?: string }> {
  return site.shootComment({ commentId });
}

// One-click wp-admin login: quick, the user is waiting on it.
const login = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "30 seconds",
  retry: { maximumAttempts: 2, initialInterval: "1 second" },
});

/** Prepares a one-time wp-admin login (the web app holds the token; only its hash comes here). */
export async function wpLoginWorkflow(input: { projectId: string; envName: "staging" | "live"; tokenHash: string }): Promise<{ ok: true }> {
  return login.prepareWpLogin(input);
}

/** Admin unlock (minutes > 0) or lock (0) of the live wp-admin. */
export async function liveLockWorkflow(input: { projectId: string; minutes: number; actorId: string | null }): Promise<{ unlockedUntil: string | null }> {
  return login.setLiveLock(input);
}

/** When staging was last changed in wp-admin (for "is there anything to publish?"). */
export async function stagingChangedWorkflow({ projectId }: { projectId: string }): Promise<{ changedAt: number; edits: string[] }> {
  const { changedAt } = await login.stagingChangedAt({ projectId });
  // What those edits are (page text / photos), for the "What will be published" list.
  const edits = changedAt ? await login.previewStagingEdits({ projectId }).catch(() => [] as string[]) : [];
  return { changedAt, edits };
}

/** Puts the login + lock mu-plugins on every environment (sites built before the lock existed). */
export async function siteGuardsWorkflow({ projectId }: { projectId: string }): Promise<{ envs: string[] }> {
  return login.ensureSiteGuards({ projectId });
}

export type PluginUpdateResult = { ok: true; changes: string[]; warnings: string[]; qa: QaResult } | { ok: false; error: string };

/**
 * "Update plugins" on staging (live never updates by itself): snapshot → update → check the site
 * (restore the snapshot if it broke) → QA. Publish afterwards puts the new versions live.
 */
export async function updatePluginsWorkflow({ projectId, actorId }: { projectId: string; actorId: string | null }): Promise<PluginUpdateResult> {
  const { stagingId } = await site.siteEnvIds({ projectId });
  const { snapshotId } = await site.takeSnapshot({ envId: stagingId, reason: "manual", actorId, note: "Before plugin update", keepBusy: true });
  let r: { changes: string[]; warnings: string[] };
  try {
    r = await site.updateStagingPlugins({ projectId });
    await site.smokeCheck({ envId: stagingId });
  } catch (e) {
    const error = errText(e);
    await site.restoreSnapshot({ snapshotId }).catch(() => undefined);
    await site.clearStep({ projectId }).catch(() => undefined);
    await site.auditSite({ projectId, action: "site.plugins_update_failed", actorId, after: { error } });
    return { ok: false, error: `${error} (staging was restored to how it was)` };
  }
  await site.auditSite({ projectId, action: "site.plugins_updated", actorId, after: r });
  const qaRes = await wf.executeChild(qaWorkflow, { args: [{ projectId, actorId }], workflowId: `qa-${projectId}-${wf.uuid4()}` });
  return { ok: true, ...r, qa: qaRes };
}

/* ---------------- AI edit agent (Phase 4) ---------------- */

const agent = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "20 minutes",
  heartbeatTimeout: "40 seconds",
  retry: { maximumAttempts: 1 },
});

export interface AgentDecision {
  decision: "approve" | "discard";
  actorId: string;
}
export const agentDecisionSignal = wf.defineSignal<[AgentDecision]>("agentDecision");

/**
 * Plan → snapshot + before shots → edit + deploy to staging + after shots →
 * wait (durably, up to 7 days) for an Admin to approve or discard.
 */
export async function agentWorkflow({ sessionId }: { sessionId: string }): Promise<string> {
  let decision: AgentDecision | null = null;
  wf.setHandler(agentDecisionSignal, (d) => {
    decision ??= d;
  });
  try {
    // Merge edits made in WP admin first, so the agent's import keeps them.
    if (wf.patched("agent-wp-sync")) await agent.agentSyncStep({ sessionId });
    const { refused } = await agent.agentPlanStep({ sessionId });
    if (refused) return "refused";
    await agent.agentBeforeStep({ sessionId });
    await agent.agentApplyStep({ sessionId });
  } catch (e) {
    await agent.agentFailStep({ sessionId, error: errText(e) });
    return "failed";
  }
  const got = await wf.condition(() => decision !== null, "7 days");
  const d = decision as AgentDecision | null;
  await agent.agentFinalizeStep({ sessionId, decision: got && d ? d.decision : "expired", actorId: d?.actorId ?? null });
  return got && d ? d.decision : "expired";
}

/** Design-stage AI chat message: edits the current design and saves a new version straight away. */
export async function agentDesignWorkflow({ sessionId }: { sessionId: string }): Promise<string> {
  try {
    const r = await agent.agentDesignEditStep({ sessionId });
    return r.ok ? "applied" : "refused";
  } catch (e) {
    await agent.agentFailStep({ sessionId, error: errText(e) });
    return "failed";
  }
}

/* ---------------- Launch + publish (Phase 5) ---------------- */

/** Provision live, copy staging → live, check it, snapshot it. */
export async function launchSiteWorkflow({ projectId, actorId }: { projectId: string; actorId: string | null }): Promise<SiteResult> {
  let liveId: string | undefined;
  try {
    const { stagingId } = await site.siteEnvIds({ projectId });
    ({ envId: liveId } = await site.ensureLiveEnv({ projectId }));
    await site.takeSnapshot({ envId: stagingId, reason: "launch", actorId, note: "Staging as launched" });
    await site.provisionEnvironment({ envId: liveId });
    await site.promoteToLive({ projectId });
    await site.smokeCheck({ envId: liveId });
    await site.takeSnapshot({ envId: liveId, reason: "launch", actorId, note: "First live version" });
    await site.setProjectLiveSite({ projectId, status: "live" });
    await site.auditSite({ projectId, action: "site.launched", actorId });
    return { ok: true, envId: liveId };
  } catch (e) {
    await site.clearStep({ projectId }).catch(() => undefined);
    return { ok: false, error: errText(e) };
  }
}

/** After launch: push staging (e.g. approved AI edits) to live. Live is snapshotted first and restored on failure. */
export async function publishSiteWorkflow({ projectId, actorId }: { projectId: string; actorId: string | null }): Promise<SiteResult> {
  const { liveId } = await site.siteEnvIds({ projectId });
  if (!liveId) return { ok: false, error: "The site has not been launched yet" };
  const { snapshotId } = await site.takeSnapshot({ envId: liveId, reason: "pre_publish", actorId, note: "Live before publish", keepBusy: true });
  try {
    // Edits made in WP admin on live (or staging) would be overwritten by the copy: merge them into
    // the design and put that on staging first, so what gets published keeps them.
    if (wf.patched("publish-wp-sync")) {
      const synced = await site.syncWpEdits({ projectId, actorId, reason: "before publish" });
      if (synced.designId) {
        const { stagingId } = await site.siteEnvIds({ projectId });
        await site.takeSnapshot({ envId: stagingId, reason: "pre_build", actorId, note: "Staging before merging WordPress edits" });
        await site.importContent({ envId: stagingId, designId: synced.designId });
        await site.smokeCheck({ envId: stagingId });
      }
    }
    const promoted = await site.promoteToLive({ projectId });
    await site.smokeCheck({ envId: liveId });
    await site.takeSnapshot({ envId: liveId, reason: "published", actorId, note: "Published from staging" });
    await site.auditSite({ projectId, action: "site.published", actorId, after: { files: promoted.files } });
    return { ok: true, envId: liveId };
  } catch (e) {
    const error = errText(e);
    await site.restoreSnapshot({ snapshotId }).catch(() => undefined);
    await site.clearStep({ projectId }).catch(() => undefined);
    await site.auditSite({ projectId, action: "site.publish_failed", actorId, after: { error } });
    return { ok: false, error: `${error} (live was restored to its previous version)` };
  }
}

/* ---------------- Ops agent (docs/09) ---------------- */

// Best effort: a failed explanation must never affect a project. One retry for DB/Gemini blips.
const ops = wf.proxyActivities<typeof activities>({
  startToCloseTimeout: "5 minutes",
  heartbeatTimeout: "40 seconds",
  retry: { maximumAttempts: 2, initialInterval: "10 seconds" },
});

/** Explains one failure / starter fallback (started by applyTransition, never by ProjectWorkflow). */
export async function opsTriageWorkflow(input: Parameters<typeof activities.triageIncident>[0]): Promise<void> {
  await ops.triageIncident(input);
}

/** Daily digest for every agency (Temporal schedule "ops-daily-digest"). */
export async function opsDigestWorkflow(input: { day?: string } = {}): Promise<void> {
  await ops.dailyDigest(input);
}
