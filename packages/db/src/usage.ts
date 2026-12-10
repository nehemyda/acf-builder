/**
 * Time + Gemini tokens + estimated cost per website (admin Usage page and `pnpm usage`).
 *
 * Tokens: designs.ai_usage (generation, visual review, client revisions) + agent_sessions.ai_usage.
 * Agent edits are counted once, from agent_sessions (plan + apply); their design rows repeat part of it.
 * Output tokens include Gemini's thinking tokens (billed as output).
 *
 * Time comes from the audit log, so waiting for people (admin / client approvals) is kept apart:
 *  - design: from the moment the design that reached review started generating → design_internal_review
 *    (a crashed earlier attempt doesn't count)
 *  - build + QA: provisioning → ready_for_launch
 *
 * Prices are USD per 1M tokens: defaults are the Gemini Pro / Flash standard tier, override with
 * AI_PRICE_PRO_IN / AI_PRICE_PRO_OUT / AI_PRICE_FLASH_IN / AI_PRICE_FLASH_OUT in .env.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "./index";
import { agentSessions, auditLogs, designs, projects, type AiUsage } from "./schema";

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export function usagePrices() {
  return {
    pro: { in: num(process.env.AI_PRICE_PRO_IN, 2), out: num(process.env.AI_PRICE_PRO_OUT, 12) },
    flash: { in: num(process.env.AI_PRICE_FLASH_IN, 0.75), out: num(process.env.AI_PRICE_FLASH_OUT, 3.75) },
  };
}

export function estimateCost(model: string | undefined, input = 0, output = 0): number {
  const p = usagePrices();
  const price = /flash/i.test(model ?? "") ? p.flash : p.pro;
  return (input * price.in + output * price.out) / 1e6;
}

export interface UsageRow {
  label: string;
  /** "design" | "review" | "revision" | "agent" | "other" */
  kind: string;
  model: string;
  calls: number;
  input: number;
  output: number;
  cost: number;
  at: Date;
}

export interface ProjectUsage {
  projectId: string;
  name: string;
  status: string;
  createdAt: Date;
  designMs: number;
  buildMs: number;
  waitMs: number;
  rows: UsageRow[];
  total: { calls: number; input: number; output: number; cost: number };
  /** The visual review ran but its tokens weren't recorded (designs made before review tracking). */
  reviewMissing: boolean;
}

function rowsFrom(label: string, fallbackKind: string, u: AiUsage | null | undefined, at: Date): UsageRow[] {
  if (!u) return [];
  if (u.steps && Object.keys(u.steps).length) {
    return Object.entries(u.steps).map(([step, s]) => ({
      label: `${label} · ${step}`,
      kind: step,
      model: s.model ?? u.model,
      calls: s.calls ?? 0,
      input: s.inputTokens ?? 0,
      output: s.outputTokens ?? 0,
      cost: estimateCost(s.model ?? u.model, s.inputTokens, s.outputTokens),
      at,
    }));
  }
  if (!u.calls) return [];
  return [{ label, kind: fallbackKind, model: u.model, calls: u.calls, input: u.inputTokens ?? 0, output: u.outputTokens ?? 0, cost: estimateCost(u.model, u.inputTokens, u.outputTokens), at }];
}

/** Usage for every project of an organization (or one project). */
export async function projectUsage(opts: { organizationId?: string; projectId?: string }): Promise<ProjectUsage[]> {
  const where = opts.projectId ? eq(projects.id, opts.projectId) : opts.organizationId ? eq(projects.organizationId, opts.organizationId) : undefined;
  const ps = await db.select().from(projects).where(where).orderBy(asc(projects.createdAt));
  if (!ps.length) return [];
  const ids = ps.map((p) => p.id);
  const [allDesigns, allAgent, allLogs] = await Promise.all([
    db.select().from(designs).where(inArray(designs.projectId, ids)).orderBy(asc(designs.version)),
    db.select().from(agentSessions).where(inArray(agentSessions.projectId, ids)).orderBy(asc(agentSessions.createdAt)),
    db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, "project"), eq(auditLogs.action, "project.status_changed"), inArray(auditLogs.entityId, ids)))
      .orderBy(asc(auditLogs.createdAt)),
  ]);

  return ps.map((p) => {
    const ds = allDesigns.filter((d) => d.projectId === p.id);
    const changes = allLogs
      .filter((l) => l.entityId === p.id)
      .map((l) => ({
        to: (l.after as { status?: string } | null)?.status,
        at: l.createdAt.getTime(),
        designId: (l.meta as { designId?: string } | null)?.designId,
      }));
    const first = (to: string, after = 0) => changes.find((c) => c.to === to && c.at >= after);

    const reviewed = first("design_internal_review");
    const reviewedDesign = reviewed?.designId ? ds.find((d) => d.id === reviewed.designId) : undefined;
    const designStart = reviewedDesign?.createdAt.getTime() ?? first("design_generating")?.at ?? 0;
    const designMs = reviewed && designStart ? Math.max(0, reviewed.at - designStart) : 0;
    const buildStart = reviewed ? first("provisioning", reviewed.at) : undefined;
    const buildEnd = buildStart ? first("ready_for_launch", buildStart.at) : undefined;
    const buildMs = buildStart && buildEnd ? buildEnd.at - buildStart.at : 0;
    const waitMs = reviewed && buildStart ? buildStart.at - reviewed.at : 0;

    const rows: UsageRow[] = [];
    for (const d of ds) {
      if (d.source === "agent_edit") continue;
      const label = `v${d.version} ${d.source === "ai_generate" ? "design" : "revision"}`;
      rows.push(...rowsFrom(label, d.source === "ai_generate" ? "design" : "revision", d.aiUsage, d.createdAt));
    }
    allAgent
      .filter((a) => a.projectId === p.id)
      .forEach((a, i) => rows.push(...rowsFrom(`AI agent edit ${i + 1}`, "agent", a.aiUsage, a.createdAt)));

    const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, input: t.input + r.input, output: t.output + r.output, cost: t.cost + r.cost }), { calls: 0, input: 0, output: 0, cost: 0 });
    const reviewMissing = ds.some((d) => d.source === "ai_generate" && d.aiUsage && !d.aiUsage.steps?.review && (d.selfReview?.loops ?? 0) > 0);
    return { projectId: p.id, name: p.name, status: p.status, createdAt: p.createdAt, designMs, buildMs, waitMs, rows, total, reviewMissing };
  });
}
