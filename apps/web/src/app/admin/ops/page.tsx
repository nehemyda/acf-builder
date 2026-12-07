import Link from "next/link";
import { and, count, db, desc, eq, gte, opsDigests, opsIncidents, projects, sql, type AiUsage } from "@acfb/db";
import { estimateCost } from "@acfb/db/usage";
import { Badge, Card, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/session";
import { Pager } from "@/components/pager";
import { parsePage, withParams } from "@/lib/paging";
import { IncidentActions } from "./incident-actions";

export const metadata = { title: "Ops agent" };
export const dynamic = "force-dynamic";

const BUDGET = Number(process.env.OPS_BUDGET_USD_DAY ?? 2);
const SOURCE: Record<string, { label: string; tone: "neutral" | "primary" | "success" | "warning" }> = {
  rule: { label: "Known cause", tone: "success" },
  cached: { label: "Seen before", tone: "success" },
  ai: { label: "AI explained", tone: "primary" },
  none: { label: "Not explained", tone: "warning" },
};
const SEVERITY_TONE = { high: "danger", medium: "warning", low: "neutral" } as const;
const KIND: Record<string, string> = { design: "Design", build: "Build", qa: "QA", fallback: "Starter fallback" };

const cost = (u: AiUsage | null) => (u ? estimateCost(u.model, u.inputTokens, u.outputTokens) : 0);
const when = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

interface DayStats {
  [k: string]: number | string | null;
}
const METRICS: [string, string][] = [
  ["designsReady", "Designs ready"],
  ["designFailed", "Designs failed"],
  ["starterFallbacks", "Starter fallbacks"],
  ["sitesReady", "Sites ready"],
  ["buildFailed", "Builds failed"],
  ["qaFailed", "QA failed"],
  ["qaFirstPass", "QA passed / runs"],
  ["avgDesignMinutes", "Avg AI design time (min)"],
  ["avgDesignCostUsd", "Avg AI cost per design ($)"],
];

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

export default async function OpsPage({ searchParams }: PageProps<"/admin/ops">) {
  const u = await requireAdmin();
  const sp = await searchParams;
  const show = sp.show === "all" ? "all" : "open";
  const dayParam = typeof sp.day === "string" ? sp.day : null;
  const org = u.organizationId;
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");

  const { page, size, offset } = parsePage(sp, 20);
  const incidentWhere = and(eq(opsIncidents.organizationId, org), show === "open" ? eq(opsIncidents.state, "open") : gte(opsIncidents.createdAt, since30));
  const [incidents, [{ n: incidentTotal } = { n: 0 }], counts, top, digests, spendRows] = await Promise.all([
    db
      .select({ i: opsIncidents, projectName: projects.name })
      .from(opsIncidents)
      .leftJoin(projects, eq(projects.id, opsIncidents.projectId))
      .where(incidentWhere)
      .orderBy(desc(opsIncidents.createdAt))
      .limit(size)
      .offset(offset),
    db.select({ n: count() }).from(opsIncidents).where(incidentWhere),
    db
      .select({
        open: sql<number>`count(*) filter (where ${opsIncidents.state} = 'open')::int`,
        month: sql<number>`count(*) filter (where ${opsIncidents.createdAt} >= ${since30})::int`,
        free: sql<number>`count(*) filter (where ${opsIncidents.createdAt} >= ${since30} and ${opsIncidents.source} in ('rule', 'cached'))::int`,
      })
      .from(opsIncidents)
      .where(eq(opsIncidents.organizationId, org)),
    db
      .select({ fingerprint: opsIncidents.fingerprint, count: sql<number>`count(*)::int`, cause: sql<string>`max(${opsIncidents.explanation}->>'cause')`, last: sql<Date>`max(${opsIncidents.createdAt})` })
      .from(opsIncidents)
      .where(and(eq(opsIncidents.organizationId, org), gte(opsIncidents.createdAt, since30)))
      .groupBy(opsIncidents.fingerprint)
      .orderBy(desc(sql`count(*)`))
      .limit(8),
    db.select().from(opsDigests).where(eq(opsDigests.organizationId, org)).orderBy(desc(opsDigests.day)).limit(14),
    Promise.all([
      db.select({ u: opsIncidents.aiUsage }).from(opsIncidents).where(and(eq(opsIncidents.organizationId, org), gte(opsIncidents.createdAt, today))),
      db.select({ u: opsDigests.aiUsage }).from(opsDigests).where(and(eq(opsDigests.organizationId, org), gte(opsDigests.createdAt, today))),
    ]),
  ]);
  const c = counts[0] ?? { open: 0, month: 0, free: 0 };
  const spent = spendRows.flat().reduce((n, r) => n + cost(r.u), 0);
  const digest = (dayParam && digests.find((d) => d.day === dayParam)) || digests[0];
  const ds = digest?.stats as { yesterday?: DayStats; previous7Days?: DayStats } | undefined;
  const seen = new Map(top.map((t) => [t.fingerprint, t.count]));

  return (
    <>
      <PageHeader
        title="Ops agent"
        subtitle="Explains every failure and sums up each day. Known causes are explained without AI; it suggests fixes, you decide."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Open incidents" value={String(c.open)} />
        <Stat label="Incidents (30 days)" value={String(c.month)} hint={c.month ? `${Math.round((c.free / c.month) * 100)}% explained without AI` : undefined} />
        <Stat label="Ops AI spend today" value={`$${spent.toFixed(2)}`} hint={`Daily cap $${BUDGET.toFixed(2)} (whole platform)`} />
        <Stat label="Repeated problems" value={String(top.filter((t) => t.count >= 3).length)} hint="Seen 3+ times in 30 days" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          {/* Daily digest */}
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Daily digest{digest ? ` — ${digest.day}` : ""}</h2>
              {digest && <Badge tone={digest.source === "ai" ? "primary" : "neutral"}>{digest.source === "ai" ? "AI summary" : "Numbers only"}</Badge>}
            </div>
            {!digest ? (
              <p className="text-sm text-muted">No digest yet. One is written every morning (07:00 UTC) for the day before, when there was activity.</p>
            ) : (
              <>
                {digest.summary && (
                  <div className="mb-4 space-y-3 text-sm">
                    <p className="font-medium">{digest.summary.headline}</p>
                    {digest.summary.points.length > 0 && (
                      <ul className="list-disc space-y-1 pl-5 text-muted">
                        {digest.summary.points.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    )}
                    {digest.summary.fixes.length > 0 && (
                      <div>
                        <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Fix next</div>
                        <ol className="list-decimal space-y-1 pl-5">
                          {digest.summary.fixes.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
                {ds?.yesterday && (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted">
                        <th className="py-1.5 font-medium">Metric</th>
                        <th className="py-1.5 text-right font-medium">That day</th>
                        <th className="py-1.5 text-right font-medium">7 days before</th>
                      </tr>
                    </thead>
                    <tbody>
                      {METRICS.map(([k, label]) => (
                        <tr key={k} className="border-b border-border/60 last:border-0">
                          <td className="py-1.5">{label}</td>
                          <td className="py-1.5 text-right tabular-nums">{ds.yesterday?.[k] ?? "—"}</td>
                          <td className="py-1.5 text-right tabular-nums text-muted">{ds.previous7Days?.[k] ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {digests.length > 1 && (
                  <div className="mt-4 flex flex-wrap gap-1.5 text-xs">
                    {digests.map((d) => (
                      <Link
                        key={d.id}
                        href={`/admin/ops?day=${d.day}${show === "all" ? "&show=all" : ""}`}
                        className={d.id === digest.id ? "rounded-md bg-primary px-2 py-1 text-white" : "rounded-md border border-border px-2 py-1 hover:bg-primary-soft"}
                      >
                        {d.day.slice(5)}
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )}
          </Card>

          {/* Incidents */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Incidents</h2>
              <div className="flex gap-1 text-xs">
                {(["open", "all"] as const).map((s) => (
                  <Link
                    key={s}
                    href={`/admin/ops?show=${s}${dayParam ? `&day=${dayParam}` : ""}`}
                    className={s === show ? "rounded-md bg-primary px-2.5 py-1 text-white" : "rounded-md border border-border px-2.5 py-1 hover:bg-primary-soft"}
                  >
                    {s === "open" ? "Open" : "All (30 days)"}
                  </Link>
                ))}
              </div>
            </div>
            {incidents.length === 0 ? (
              <Card className="p-5 text-sm text-muted">{show === "open" ? "No open incidents. 🎉" : "No incidents in the last 30 days."}</Card>
            ) : (
              <div className="space-y-3">
                {incidents.map(({ i, projectName }) => {
                  const e = i.explanation;
                  const src = SOURCE[i.source] ?? SOURCE.none!;
                  const times = seen.get(i.fingerprint) ?? 1;
                  return (
                    <Card key={i.id} id={i.id} className={`scroll-mt-24 p-4 ${i.state !== "open" ? "opacity-70" : ""}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge>{KIND[i.kind] ?? i.kind}</Badge>
                            {e && <Badge tone={SEVERITY_TONE[e.severity]}>{e.severity}</Badge>}
                            <Badge tone={src.tone}>{src.label}</Badge>
                            {times > 1 && <Badge tone="warning">seen {times}× in 30 days</Badge>}
                            {i.state !== "open" && <Badge>{i.state}</Badge>}
                          </div>
                          <div className="mt-1.5 font-medium">
                            {i.projectId ? (
                              <Link href={`/admin/projects/${i.projectId}`} className="hover:underline">
                                {projectName ?? i.title}
                              </Link>
                            ) : (
                              i.title
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs text-muted">{when(i.createdAt)}</span>
                      </div>
                      {e && (
                        <div className="mt-2 space-y-1.5 text-sm">
                          <p>{e.cause}</p>
                          <p className="text-muted">
                            <span className="font-medium text-foreground">Fix: </span>
                            {e.fix}
                          </p>
                          <p className="text-xs text-muted">
                            Area: {e.component} · {e.retry ? "Retry should work" : "Retry alone won't fix it"} · <code className="text-[11px]">{i.fingerprint}</code>
                          </p>
                        </div>
                      )}
                      <div className="mt-3">
                        <IncidentActions incidentId={i.id} state={i.state} />
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
            <Pager page={page} size={size} total={incidentTotal} href={(n) => withParams("/admin/ops", { show: show === "all" ? "all" : undefined, day: dayParam ?? undefined }, { page: n })} />
          </div>
        </div>

        {/* Top problems */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            <h3 className="mb-3 font-semibold">Top problems (30 days)</h3>
            {top.length === 0 ? (
              <p className="text-sm text-muted">Nothing yet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {top.map((t) => (
                  <li key={t.fingerprint}>
                    <div className="flex items-center justify-between gap-2">
                      <code className="truncate text-xs">{t.fingerprint}</code>
                      <span className="shrink-0 tabular-nums text-xs font-semibold">{t.count}×</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{t.cause}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="p-5 text-xs text-muted">
            Problems seen 3+ times become improvement proposals in Phase 2 (docs/09). Each digest is also saved to <code>data/ops/</code>.
          </Card>
        </div>
      </div>
    </>
  );
}
