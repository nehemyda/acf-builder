/**
 * AI edit agent activities (docs/02 §7): plan → snapshot + "before" shots →
 * edit Design Spec → deploy to staging → "after" shots + diff → wait for approval.
 * Discard (or any failure after deploy) restores the pre-agent snapshot.
 */
import { chromium } from "playwright";
import { buildDesignInput, changedPages, diffSpecs, executeAgentPlan, planAgentEdit, type ChatTurn } from "@acfb/ai";
import type { Answers } from "@acfb/industries";
import {
  agentActions,
  agentSessions,
  and,
  db,
  designComments,
  designs,
  desc,
  eq,
  isNull,
  lt,
  formSubmissions,
  max,
  projects,
  siteEnvironments,
  writeAudit,
  type AgentOperation,
  type AiUsage,
} from "@acfb/db";
import { importContent, restoreSnapshot, smokeCheck, takeSnapshot } from "../sites/activities";
import { syncWpEdits } from "../sites/sync";
import { putObject } from "../storage";

async function load(sessionId: string) {
  const s = await db.query.agentSessions.findFirst({ where: eq(agentSessions.id, sessionId) });
  if (!s) throw new Error("Agent session not found");
  if (!s.environmentId) throw new Error("This AI change is for the design, not a site");
  const env = await db.query.siteEnvironments.findFirst({ where: eq(siteEnvironments.id, s.environmentId) });
  const project = await db.query.projects.findFirst({ where: eq(projects.id, s.projectId) });
  if (!env || !project) throw new Error("Site or project missing");
  return { s, env, project };
}

async function log(sessionId: string, tool: string, input: unknown, output: unknown, ok = true, durationMs?: number) {
  const [{ n } = { n: 0 }] = await db.select({ n: max(agentActions.seq) }).from(agentActions).where(eq(agentActions.sessionId, sessionId));
  await db.insert(agentActions).values({ sessionId, seq: (n ?? 0) + 1, tool, input: input as object, output: output as object, ok, durationMs: durationMs ?? null });
}

async function brief(projectId: string) {
  const sub = await db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, projectId), eq(formSubmissions.isDraft, false)),
    orderBy: desc(formSubmissions.version),
  });
  return buildDesignInput((sub?.data ?? {}) as Answers);
}

const sumUsage = (a: AiUsage | null | undefined, b: { model: string; inputTokens: number; outputTokens: number; calls: number; durationMs: number }): AiUsage => ({
  provider: "google",
  model: b.model,
  inputTokens: (a?.inputTokens ?? 0) + b.inputTokens,
  outputTokens: (a?.outputTokens ?? 0) + b.outputTokens,
  calls: (a?.calls ?? 0) + b.calls,
  durationMs: (a?.durationMs ?? 0) + b.durationMs,
});

/** 1. Plan. Returns refused=true when the request is outside what the agent may do. */
/**
 * 0. Keep edits made in WP admin: merge them into the design before the agent plans, so the
 * agent's import doesn't overwrite them (sites/sync.ts).
 */
export async function agentSyncStep({ sessionId }: { sessionId: string }): Promise<{ changes: number }> {
  const { s, project } = await load(sessionId);
  const t = Date.now();
  const r = await syncWpEdits({ projectId: project.id, actorId: s.requestedBy, reason: "before AI edit" });
  await log(sessionId, "wp.sync", { reason: "before AI edit" }, { designId: r.designId, version: r.version, changes: r.changes.map((c) => `${c.env}: ${c.summary}`), warnings: r.warnings }, true, Date.now() - t);
  return { changes: r.changes.length };
}

export async function agentPlanStep({ sessionId }: { sessionId: string }): Promise<{ refused: boolean }> {
  const { s, env, project } = await load(sessionId);
  // The project's approved design is the newest intended content (it includes synced WP edits).
  const baseId = project.approvedDesignId ?? env.designId;
  const d = baseId ? await db.query.designs.findFirst({ where: eq(designs.id, baseId) }) : undefined;
  if (!d?.spec) throw new Error("The site has no deployed design");
  const t = Date.now();
  const { plan, usage } = await planAgentEdit(d.spec, s.request, { history: await chatHistory(s.projectId, s.createdAt), stage: "site" });
  await log(sessionId, "plan", { request: s.request }, plan, true, Date.now() - t);
  if (plan.refusal || plan.operations.length === 0) {
    await db
      .update(agentSessions)
      .set({ status: "failed", summary: plan.summary, error: plan.refusal ?? "The agent found nothing to change.", aiUsage: sumUsage(null, usage), baseDesignId: d.id })
      .where(eq(agentSessions.id, sessionId));
    return { refused: true };
  }
  await db
    .update(agentSessions)
    .set({ status: "working", plan: plan.operations as AgentOperation[], summary: plan.summary, baseDesignId: d.id, aiUsage: sumUsage(null, usage) })
    .where(eq(agentSessions.id, sessionId));
  return { refused: false };
}

async function shootPages(sessionId: string, url: string, pages: string[], which: "before" | "after", keyBase: string) {
  const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP *.acfb.localhost 127.0.0.1"] });
  const out: Record<string, string> = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    for (const slug of pages) {
      await page.goto(`${url}${slug === "home" ? "/" : `/${slug}/`}?acfb_screenshot=1`, { waitUntil: "networkidle" });
      const key = `${keyBase}/${slug}-${which}.png`;
      await putObject(key, await page.screenshot({ fullPage: true }), "image/png");
      out[slug] = key;
    }
  } finally {
    await browser.close();
  }
  return out;
}

function pagesFromPlan(ops: AgentOperation[], allPages: string[]) {
  if (ops.some((o) => o.op === "update_tokens" || o.op === "update_header" || o.op === "update_footer")) return allPages.slice(0, 3);
  return [...new Set(ops.map((o) => o.page).filter((p): p is string => Boolean(p)))].slice(0, 5);
}

/** 2. Safety snapshot + "before" screenshots. */
export async function agentBeforeStep({ sessionId }: { sessionId: string }) {
  const { s, env, project } = await load(sessionId);
  const { snapshotId } = await takeSnapshot({ envId: env.id, reason: "pre_agent", actorId: s.requestedBy, note: `Before AI edit: ${s.request.slice(0, 80)}`, keepBusy: true });
  const base = await db.query.designs.findFirst({ where: eq(designs.id, s.baseDesignId!) });
  const pages = pagesFromPlan(s.plan, base?.spec?.pages.map((p) => p.slug) ?? ["home"]);
  const before = await shootPages(sessionId, env.url, pages, "before", `org/${project.organizationId}/projects/${project.id}/agent/${sessionId}`);
  await db
    .update(agentSessions)
    .set({ preSnapshotId: snapshotId, screenshots: Object.fromEntries(Object.entries(before).map(([k, v]) => [k, { before: v }])) })
    .where(eq(agentSessions.id, sessionId));
  await log(sessionId, "snapshot", { reason: "pre_agent" }, { snapshotId, pages });
}

/** 3. Execute the plan → new design version → deploy to staging → diff + "after" screenshots. */
export async function agentApplyStep({ sessionId }: { sessionId: string }) {
  const { s, env, project } = await load(sessionId);
  const base = await db.query.designs.findFirst({ where: eq(designs.id, s.baseDesignId!) });
  if (!base?.spec) throw new Error("Base design missing");
  const input = await brief(project.id);

  const { fillStockPhotos } = await import("../photos");
  const res = await executeAgentPlan(base.spec, s.plan as never, input, (tool, i, o, ok, ms) => log(sessionId, tool, i, o, ok, ms), async (spec) => {
    const r = await fillStockPhotos(spec, project.id);
    if (r.filled === 0 && r.errors[0]) throw new Error(r.errors[0]);
    return `${r.filled} photo(s) added${r.provider ? ` from ${r.provider}` : ""}${r.failed ? `, ${r.failed} left as placeholders` : ""}`;
  });
  const changes = diffSpecs(base.spec, res.spec);
  if (changes.length === 0) throw new Error("The agent's edits produced no changes to the site.");

  const [{ v } = { v: 0 }] = await db.select({ v: max(designs.version) }).from(designs).where(eq(designs.projectId, project.id));
  const [d] = await db
    .insert(designs)
    .values({
      projectId: project.id,
      version: (v ?? 0) + 1,
      spec: res.spec,
      source: "agent_edit",
      parentDesignId: base.id,
      status: "ready",
      issues: res.issues,
      createdBy: s.requestedBy,
      aiUsage: sumUsage(null, res.usage),
    })
    .returning();

  await db.update(agentSessions).set({ plan: res.ops as AgentOperation[], resultDesignId: d!.id, changes, aiUsage: sumUsage(s.aiUsage, res.usage) }).where(eq(agentSessions.id, sessionId));
  await log(sessionId, "design.save", { version: d!.version }, { designId: d!.id, changes: changes.length });

  const t = Date.now();
  await importContent({ envId: env.id, designId: d!.id });
  await smokeCheck({ envId: env.id });
  await log(sessionId, "deploy.staging", { designId: d!.id }, { ok: true }, true, Date.now() - t);

  const pages = [...new Set([...Object.keys(s.screenshots ?? {}), ...changedPages(changes, res.spec)])].slice(0, 5);
  const after = await shootPages(sessionId, env.url, pages, "after", `org/${project.organizationId}/projects/${project.id}/agent/${sessionId}`);
  const shots = { ...(s.screenshots ?? {}) } as Record<string, { before?: string; after?: string }>;
  for (const [k, key] of Object.entries(after)) shots[k] = { ...(shots[k] ?? {}), after: key };
  await db.update(agentSessions).set({ screenshots: shots, status: "awaiting_approval" }).where(eq(agentSessions.id, sessionId));
  await db.update(siteEnvironments).set({ currentStep: null }).where(eq(siteEnvironments.id, env.id));
}

/** 4. Approve (keep) or discard (restore the pre-agent snapshot). */
export async function agentFinalizeStep({ sessionId, decision, actorId }: { sessionId: string; decision: "approve" | "discard" | "expired"; actorId: string | null }) {
  const { s, env, project } = await load(sessionId);
  if (decision === "approve") {
    // The approved edit becomes the design the site is built from.
    await db.update(projects).set({ approvedDesignId: s.resultDesignId, currentDesignId: s.resultDesignId }).where(eq(projects.id, project.id));
    await db.update(agentSessions).set({ status: "applied", decidedBy: actorId, decidedAt: new Date() }).where(eq(agentSessions.id, sessionId));
  } else {
    if (s.preSnapshotId) await restoreSnapshot({ snapshotId: s.preSnapshotId });
    if (s.resultDesignId) await db.update(designs).set({ status: "superseded" }).where(eq(designs.id, s.resultDesignId));
    await db.update(agentSessions).set({ status: "discarded", decidedBy: actorId, decidedAt: new Date() }).where(eq(agentSessions.id, sessionId));
    await db.update(siteEnvironments).set({ currentStep: null }).where(eq(siteEnvironments.id, env.id));
  }
  await log(sessionId, `decision.${decision}`, { actorId }, { ok: true });
  await writeAudit(db, {
    organizationId: project.organizationId,
    actorType: decision === "expired" ? "system" : "user",
    actorId,
    action: decision === "approve" ? "agent.change_applied" : "agent.change_discarded",
    entityType: "project",
    entityId: project.id,
    after: { sessionId, request: s.request, changes: s.changes.length, designId: s.resultDesignId },
  });
}

/** Failure: if anything was deployed, put the site back. */
export async function agentFailStep({ sessionId, error }: { sessionId: string; error: string }) {
  const row = await db.query.agentSessions.findFirst({ where: eq(agentSessions.id, sessionId) });
  if (row && !row.environmentId) {
    await db.update(agentSessions).set({ status: "failed", error }).where(eq(agentSessions.id, sessionId));
    return;
  }
  const { s, env } = await load(sessionId);
  let restored = false;
  if (s.preSnapshotId && s.resultDesignId) {
    await restoreSnapshot({ snapshotId: s.preSnapshotId }).then(() => (restored = true)).catch(() => undefined);
  }
  await db
    .update(agentSessions)
    .set({ status: "failed", error: `${error}${restored ? " (site restored to its previous state)" : ""}` })
    .where(eq(agentSessions.id, sessionId));
  await db.update(siteEnvironments).set({ currentStep: null }).where(eq(siteEnvironments.id, env.id));
  await log(sessionId, "failed", {}, { error, restored }, false);
}

const OUTCOME: Record<string, string> = { applied: "done and kept", discarded: "done, then undone", failed: "not done", awaiting_approval: "done, waiting for a decision" };

/** Earlier messages of the project's AI chat (oldest first), for follow-up requests. */
async function chatHistory(projectId: string, before: Date): Promise<ChatTurn[]> {
  const rows = await db.query.agentSessions.findMany({
    where: and(eq(agentSessions.projectId, projectId), lt(agentSessions.createdAt, before)),
    orderBy: desc(agentSessions.createdAt),
    limit: 6,
  });
  return rows.reverse().map((r) => ({ request: r.request, summary: r.summary, outcome: OUTCOME[r.status] ?? r.status }));
}

/**
 * Design stage (no WordPress yet): plan + edit the current design and save it as a new version
 * straight away (the chat's "apply straight away"). Open comments move to the new version.
 * Undo (web) puts the previous version back.
 */
export async function agentDesignEditStep({ sessionId }: { sessionId: string }): Promise<{ ok: boolean }> {
  const s = await db.query.agentSessions.findFirst({ where: eq(agentSessions.id, sessionId) });
  if (!s) throw new Error("Agent session not found");
  const project = await db.query.projects.findFirst({ where: eq(projects.id, s.projectId) });
  if (!project?.currentDesignId) throw new Error("The project has no design yet");
  const base = await db.query.designs.findFirst({ where: eq(designs.id, project.currentDesignId) });
  if (!base?.spec) throw new Error("The current design is empty");

  let t = Date.now();
  const { plan, usage } = await planAgentEdit(base.spec, s.request, { history: await chatHistory(s.projectId, s.createdAt), stage: "design" });
  await log(sessionId, "plan", { request: s.request }, plan, true, Date.now() - t);
  if (plan.refusal || plan.operations.length === 0) {
    await db
      .update(agentSessions)
      .set({ status: "failed", summary: plan.summary, error: plan.refusal ?? "The AI found nothing to change.", aiUsage: sumUsage(null, usage), baseDesignId: base.id })
      .where(eq(agentSessions.id, sessionId));
    return { ok: false };
  }
  await db.update(agentSessions).set({ status: "working", plan: plan.operations as AgentOperation[], summary: plan.summary, baseDesignId: base.id, aiUsage: sumUsage(null, usage) }).where(eq(agentSessions.id, sessionId));

  const input = await brief(project.id);
  const { fillStockPhotos } = await import("../photos");
  t = Date.now();
  const res = await executeAgentPlan(base.spec, plan.operations, input, (tool, i, o, ok, ms) => log(sessionId, tool, i, o, ok, ms), async (spec) => {
    const r = await fillStockPhotos(spec, project.id);
    if (r.filled === 0 && r.errors[0]) throw new Error(r.errors[0]);
    return `${r.filled} photo(s) added${r.provider ? ` from ${r.provider}` : ""}`;
  });
  const changes = diffSpecs(base.spec, res.spec);
  if (changes.length === 0) throw new Error("The AI's edits produced no changes to the design.");

  // The project may have moved on meanwhile (e.g. approved): only replace the design it started from.
  const now = await db.query.projects.findFirst({ where: eq(projects.id, project.id) });
  if (now?.currentDesignId !== base.id || !["design_internal_review", "design_revision"].includes(now.status)) {
    throw new Error("The design changed while the AI was working. Send the message again.");
  }
  const [{ v } = { v: 0 }] = await db.select({ v: max(designs.version) }).from(designs).where(eq(designs.projectId, project.id));
  const total = sumUsage(sumUsage(null, usage), res.usage);
  await db.transaction(async (tx) => {
    const [d] = await tx
      .insert(designs)
      .values({ projectId: project.id, version: (v ?? 0) + 1, spec: res.spec, source: "agent_edit", parentDesignId: base.id, status: "ready", issues: res.issues, createdBy: s.requestedBy, aiUsage: total })
      .returning();
    await tx.update(designs).set({ status: "superseded" }).where(eq(designs.id, base.id));
    await tx.update(projects).set({ currentDesignId: d!.id }).where(eq(projects.id, project.id));
    // Open comments stay open on the new version (so "Apply comments with AI" still sees them).
    await tx
      .update(designComments)
      .set({ designId: d!.id })
      .where(and(eq(designComments.designId, base.id), isNull(designComments.resolvedAt), isNull(designComments.deletedAt)));
    await tx
      .update(agentSessions)
      .set({ status: "applied", plan: res.ops as AgentOperation[], resultDesignId: d!.id, changes, aiUsage: total, decidedAt: new Date() })
      .where(eq(agentSessions.id, sessionId));
    await writeAudit(tx, {
      organizationId: project.organizationId,
      actorType: "ai_agent",
      actorId: null,
      action: "design.chat_edit",
      entityType: "project",
      entityId: project.id,
      after: { sessionId, designId: d!.id, version: d!.version, changes: changes.length },
      meta: { request: s.request.slice(0, 500), requestedBy: s.requestedBy },
    });
  });
  await log(sessionId, "design.save", {}, { changes: changes.length }, true, Date.now() - t);
  return { ok: true };
}
