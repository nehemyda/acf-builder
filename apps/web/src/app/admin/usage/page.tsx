import Link from "next/link";
import type { ProjectStatus } from "@acfb/shared";
import { projectUsage, usagePrices, type ProjectUsage } from "@acfb/db/usage";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { Pager } from "@/components/pager";
import { parsePage, withParams } from "@/lib/paging";

export const metadata = { title: "AI usage" };
export const dynamic = "force-dynamic";

const fmtN = (n: number) => n.toLocaleString("en-US");
const fmtK = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const usd = (n: number) => `$${n.toFixed(2)}`;
const fmtT = (ms: number) => (ms <= 0 ? "—" : `${Math.floor(ms / 60000)}m ${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}s`);

const STEP_LABEL: Record<string, string> = {
  design: "AI design",
  review: "Visual review",
  revision: "Client revision",
  agent: "AI agent edit",
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

/** Cost per step kind, as a stacked bar (design vs review vs edits). */
function CostBar({ u }: { u: ProjectUsage }) {
  if (u.total.cost <= 0) return null;
  const by = new Map<string, number>();
  for (const r of u.rows) by.set(r.kind, (by.get(r.kind) ?? 0) + r.cost);
  const tone: Record<string, string> = { design: "bg-primary", review: "bg-warning", revision: "bg-success", agent: "bg-muted" };
  return (
    <div className="mt-1 flex h-1.5 w-28 overflow-hidden rounded-full bg-background" aria-hidden>
      {[...by].map(([k, c]) => (
        <div key={k} className={tone[k] ?? "bg-muted"} style={{ width: `${(c / u.total.cost) * 100}%` }} />
      ))}
    </div>
  );
}

export default async function UsagePage({ searchParams }: PageProps<"/admin/usage">) {
  const u = await requireStaff();
  const { page, size, offset } = parsePage(await searchParams);
  const list = (await projectUsage({ organizationId: u.organizationId })).reverse();
  // Totals and averages need every project; only the tables are paged.
  const shown = list.slice(offset, offset + size);
  const prices = usagePrices();

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthRows = list.flatMap((p) => p.rows.filter((r) => r.at >= monthStart));
  const monthCost = monthRows.reduce((s, r) => s + r.cost, 0);
  const monthTokens = monthRows.reduce((s, r) => s + r.input + r.output, 0);
  const all = list.reduce((s, p) => s + p.total.cost, 0);

  // Averages only over sites with complete data (full review tracking, built through QA).
  const complete = list.filter((p) => !p.reviewMissing && p.total.cost > 0 && p.designMs > 0 && p.buildMs > 0);
  const avgCost = complete.length ? complete.reduce((s, p) => s + p.total.cost, 0) / complete.length : 0;
  const avgTime = complete.length ? complete.reduce((s, p) => s + p.designMs + p.buildMs, 0) / complete.length : 0;

  return (
    <>
      <PageHeader
        title="AI usage"
        subtitle={
          <>
            Gemini tokens, estimated cost and machine time per website. Estimates use ${prices.pro.in} in / ${prices.pro.out} out per 1M
            tokens (Pro) — your Google AI Studio bill is the real number.
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Cost — ${now.toLocaleString("en-US", { month: "long" })}`} value={usd(monthCost)} hint={`${usd(all)} all time`} />
        <Stat label="Tokens this month" value={fmtK(monthTokens)} hint="input + output (incl. thinking)" />
        <Stat label="Avg cost per website" value={complete.length ? usd(avgCost) : "—"} hint={complete.length ? `${complete.length} fully tracked site(s)` : "No fully tracked site yet"} />
        <Stat label="Avg time per website" value={complete.length ? fmtT(avgTime) : "—"} hint="design + build + QA, without waiting for approvals" />
      </div>

      <Card className="mb-6 overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-b border-border bg-background text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Website</th>
              <th className="px-4 py-2 font-medium">Design</th>
              <th className="px-4 py-2 font-medium">Build + QA</th>
              <th className="px-4 py-2 font-medium">Total time</th>
              <th className="px-4 py-2 text-right font-medium">AI calls</th>
              <th className="px-4 py-2 text-right font-medium">Tokens in</th>
              <th className="px-4 py-2 text-right font-medium">Tokens out</th>
              <th className="px-4 py-2 text-right font-medium">Est. cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((p) => (
              <tr key={p.projectId} className="align-top">
                <td className="px-4 py-3">
                  <Link className="font-medium text-primary hover:underline" href={`/admin/projects/${p.projectId}`}>
                    {p.name}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={p.status as ProjectStatus} />
                    {p.reviewMissing && <Badge tone="warning">Review not tracked</Badge>}
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{fmtT(p.designMs)}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{fmtT(p.buildMs)}</td>
                <td className="px-4 py-3 tabular-nums">
                  <div className="whitespace-nowrap font-medium">{fmtT(p.designMs + p.buildMs)}</div>
                  {p.waitMs > 60_000 && <div className="text-xs text-muted">+ {fmtT(p.waitMs)} waiting for approval</div>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtN(p.total.calls)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtN(p.total.input)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtN(p.total.output)}</td>
                <td className="px-4 py-3 text-right">
                  <div className="font-semibold tabular-nums">{usd(p.total.cost)}</div>
                  <div className="flex justify-end">
                    <CostBar u={p} />
                  </div>
                </td>
              </tr>
            ))}
            {!list.length && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-muted">
                  No projects yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={page} size={size} total={list.length} href={(n) => withParams("/admin/usage", {}, { page: n })} className="-mt-3 mb-6" />

      <h2 className="mb-1 text-base font-semibold">Breakdown per step</h2>
      <p className="mb-3 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" /> AI design</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" /> Visual review</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-success" /> Client revision</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-muted" /> AI agent edit</span>
      </p>
      <div className="space-y-2">
        {shown
          .filter((p) => p.rows.length)
          .map((p) => (
            <Card key={p.projectId} className="overflow-hidden">
              <details>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-background">
                  <span className="font-medium">{p.name}</span>
                  <span className="tabular-nums text-muted">
                    {p.rows.length} step(s) · <span className="font-semibold text-foreground">{usd(p.total.cost)}</span>
                  </span>
                </summary>
                <table className="w-full border-t border-border text-sm">
                  <thead className="bg-background text-left text-xs text-muted">
                    <tr>
                      <th className="px-4 py-2 font-medium">Step</th>
                      <th className="px-4 py-2 font-medium">When</th>
                      <th className="px-4 py-2 font-medium">Model</th>
                      <th className="px-4 py-2 text-right font-medium">Calls</th>
                      <th className="px-4 py-2 text-right font-medium">In</th>
                      <th className="px-4 py-2 text-right font-medium">Out</th>
                      <th className="px-4 py-2 text-right font-medium">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {p.rows.map((r, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2">
                          {STEP_LABEL[r.kind] ?? r.kind} <span className="text-xs text-muted">({r.label})</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-muted">{r.at.toLocaleString()}</td>
                        <td className="px-4 py-2 font-mono text-xs text-muted">{r.model}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtN(r.calls)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtN(r.input)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtN(r.output)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{usd(r.cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {p.reviewMissing && (
                  <div className="border-t border-border px-4 py-2 text-xs text-muted">
                    The visual review ran for this design, but its tokens weren&apos;t recorded (made before review tracking), so the real cost is higher.
                  </div>
                )}
              </details>
            </Card>
          ))}
      </div>
    </>
  );
}
