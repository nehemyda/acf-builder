import { and, asc, auditLogs, db, eq, gte, organizations, projects } from "@acfb/db";
import { readSettings, isDesignSpeed, type DesignSpeed } from "@acfb/db/settings";
import { DEFAULT_TIMES, type StageTimes } from "./eta-shared";

export { buildTotal, DEFAULT_TIMES, minutes, type StageTimes } from "./eta-shared";

/**
 * Learns stage durations from this agency's own audit log (project.status_changed rows),
 * falling back to DEFAULT_TIMES until there are enough runs. Run inside the caller's DB context.
 */

const BUILD_STAGES = Object.keys(DEFAULT_TIMES.build);
const DESIGN_DONE = new Set(["design_internal_review", "design_client_review"]);
const LOOKBACK_DAYS = 60;
const MAX_SAMPLES = 12;
const MIN_SAMPLES = 2;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export async function stageTimes(organizationId: string): Promise<StageTimes> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000);
  const [org, rows, projs] = await Promise.all([
    db.query.organizations.findFirst({ where: eq(organizations.id, organizationId), columns: { settings: true } }),
    db
      .select({ entityId: auditLogs.entityId, after: auditLogs.after, createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(and(eq(auditLogs.organizationId, organizationId), eq(auditLogs.action, "project.status_changed"), gte(auditLogs.createdAt, since)))
      .orderBy(asc(auditLogs.entityId), asc(auditLogs.createdAt)),
    db.select({ id: projects.id, designSpeed: projects.designSpeed }).from(projects).where(eq(projects.organizationId, organizationId)),
  ]);
  const agencySpeed = readSettings(org?.settings).designSpeed;
  const speedOf = new Map(projs.map((p) => [p.id, isDesignSpeed(p.designSpeed) ? p.designSpeed : agencySpeed]));

  // Newest samples last (rows are per project, oldest first): collect, then keep the latest few.
  const design: Record<DesignSpeed, { at: number; s: number }[]> = { fast: [], standard: [], best: [] };
  const build: Record<string, { at: number; s: number }[]> = Object.fromEntries(BUILD_STAGES.map((k) => [k, []]));
  for (let i = 0; i + 1 < rows.length; i++) {
    const cur = rows[i]!;
    const next = rows[i + 1]!;
    if (cur.entityId !== next.entityId) continue;
    const from = (cur.after as { status?: string } | null)?.status;
    const to = (next.after as { status?: string } | null)?.status;
    if (!from || !to) continue;
    const s = (next.createdAt.getTime() - cur.createdAt.getTime()) / 1000;
    if (s <= 0 || s > 3 * 3600) continue;
    const at = next.createdAt.getTime();
    if (from === "design_generating" && DESIGN_DONE.has(to)) design[speedOf.get(cur.entityId) ?? agencySpeed].push({ at, s });
    // A failed QA run still took the full QA time; other failures stop early.
    else if (from in build && (from === "qa" || !to.endsWith("_failed"))) build[from]!.push({ at, s });
  }
  const pick = (xs: { at: number; s: number }[], fallback: number) => {
    const recent = xs.sort((a, b) => a.at - b.at).slice(-MAX_SAMPLES).map((x) => x.s);
    return recent.length >= MIN_SAMPLES ? Math.round(median(recent)) : fallback;
  };
  return {
    design: {
      fast: pick(design.fast, DEFAULT_TIMES.design.fast),
      standard: pick(design.standard, DEFAULT_TIMES.design.standard),
      best: pick(design.best, DEFAULT_TIMES.design.best),
    },
    build: Object.fromEntries(BUILD_STAGES.map((k) => [k, pick(build[k]!, DEFAULT_TIMES.build[k]!)])),
    designSamples: { fast: design.fast.length, standard: design.standard.length, best: design.best.length },
  };
}
