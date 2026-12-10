/**
 * Ops agent by hand (docs/09):
 *   pnpm --filter @acfb/worker ops backfill [days=30]   explain past failures that have no incident yet
 *   pnpm --filter @acfb/worker ops digest [YYYY-MM-DD]  write the digest for a day (default: yesterday)
 * Uses the same activities as the worker (rules → cache → Gemini Flash within OPS_BUDGET_USD_DAY).
 */
import { and, auditLogs, db, eq, gte, inArray, opsIncidents } from "@acfb/db";
import { dailyDigest, triageIncident } from "../src/ops/activities";
import type { TriageInput } from "../src/ops/start";

const [cmd = "backfill", arg] = process.argv.slice(2);
const KIND: Record<string, TriageInput["kind"]> = { design_failed: "design", build_failed: "build", qa_failed: "qa" };

if (cmd === "digest") {
  console.log(await dailyDigest(arg ? { day: arg } : {}));
} else {
  const since = new Date(Date.now() - Number(arg ?? 30) * 86_400_000);
  const rows = await db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.action, "project.status_changed"), gte(auditLogs.createdAt, since)));
  const failed = rows.filter((r) => (r.after as { status?: string } | null)?.status! in KIND);
  const done = new Set(
    failed.length ? (await db.select({ t: opsIncidents.triggerId }).from(opsIncidents).where(inArray(opsIncidents.triggerId, failed.map((r) => r.id)))).map((r) => r.t) : [],
  );
  for (const r of failed.filter((r) => !done.has(r.id))) {
    const meta = (r.meta ?? {}) as Record<string, unknown>;
    const status = (r.after as { status: string }).status;
    const res = await triageIncident({
      projectId: r.entityId,
      triggerId: r.id,
      kind: KIND[status]!,
      error: (typeof meta.reason === "string" && meta.reason) || (typeof meta.error === "string" ? meta.error : null),
      designId: typeof meta.designId === "string" ? meta.designId : null,
      meta,
      notify: false,
    });
    console.log(`${status.padEnd(13)} ${r.entityId} → ${res.source}`);
  }
  console.log(`done (${failed.length - done.size} new)`);
}
process.exit(0);
