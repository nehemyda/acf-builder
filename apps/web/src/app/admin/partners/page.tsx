import Link from "next/link";
import { redirect } from "next/navigation";
import { db, sql } from "@acfb/db";
import { estimateCost } from "@acfb/db/usage";
import { CopyId } from "@/components/copy-id";
import { Badge, buttonClass, Card, PageHeader } from "@/components/ui";
import { partnerPath } from "@/lib/ids";
import { requireStaff } from "@/lib/session";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Partners" };
export const dynamic = "force-dynamic";

const OPS_BUDGET = Number(process.env.OPS_BUDGET_USD_DAY ?? 2);

interface AgencyRow {
  organization_id: string;
  name: string;
  slug: string;
  pid: string;
  created_at: string;
  projects: number;
  active: number;
  live: number;
  failed: number;
  built: number;
  clients: number;
  design_in: string;
  design_out: string;
  ops_in: string;
  ops_out: string;
  open_incidents: number;
}

/**
 * Aggregates per agency, via acfb_platform_overview (migration 0020): a SECURITY DEFINER function
 * that returns counts only, and only to a super_admin. RLS stays on for everything else.
 */
async function overview(since: Date): Promise<(AgencyRow & { designCost: number; opsCost: number })[]> {
  const res = await db.execute(sql`select * from acfb_platform_overview(${since.toISOString()}::timestamptz)`);
  return (res.rows as unknown as AgencyRow[]).map((r) => ({
    ...r,
    // Designs run on Pro, the ops agent on Flash (the price table decides by model name).
    designCost: estimateCost("pro", Number(r.design_in), Number(r.design_out)),
    opsCost: estimateCost("flash", Number(r.ops_in), Number(r.ops_out)),
  }));
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

const usd = (n: number) => `$${n.toFixed(2)}`;

/** Every partner (reseller / white-label agency) on the platform — super admin only. */
export default async function PartnersPage() {
  const u = await requireStaff();
  // Partner staff see their own clients.
  if (u.role !== "super_admin") redirect(partnerPath(u.organizationPid));

  const since30 = daysAgo(30);
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const [rows, todayRows] = await Promise.all([overview(since30), overview(today)]);
  const sum = (k: keyof AgencyRow) => rows.reduce((s, r) => s + Number(r[k]), 0);
  const aiCost = rows.reduce((s, r) => s + r.designCost + r.opsCost, 0);
  const opsToday = todayRows.reduce((s, r) => s + r.opsCost, 0);
  const built = sum("built");

  return (
    <>
      <PageHeader
        title="Partners"
        subtitle="Every partner on the platform, last 30 days. Open a partner to see its clients and their websites."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Partners" value={String(rows.length)} />
        <Stat label="Clients" value={String(sum("clients"))} />
        <Stat label="Active projects" value={String(sum("active"))} hint={`${sum("projects")} in total`} />
        <Stat label="Sites live" value={String(sum("live"))} hint={`${built} built in 30 days`} />
        <Stat label="AI cost (30 days)" value={usd(aiCost)} hint={built ? `~${usd(aiCost / built)} per built site` : undefined} />
        <Stat label="Ops agent today" value={usd(opsToday)} hint={`cap ${usd(OPS_BUDGET)} / day`} />
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-border bg-background text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">PID</th>
              <th className="px-4 py-2 font-medium">Partner</th>
              <th className="px-4 py-2 text-right font-medium">Clients</th>
              <th className="px-4 py-2 text-right font-medium">Active</th>
              <th className="px-4 py-2 text-right font-medium">Live</th>
              <th className="px-4 py-2 text-right font-medium">Built (30d)</th>
              <th className="px-4 py-2 text-right font-medium">Failed now</th>
              <th className="px-4 py-2 text-right font-medium">Open incidents</th>
              <th className="px-4 py-2 text-right font-medium">AI cost (30d)</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.organization_id} className="hover:bg-background">
                <td className="whitespace-nowrap px-4 py-3">
                  <CopyId id={r.pid} />
                </td>
                <td className="px-4 py-3">
                  <Link href={partnerPath(r.pid)} className="font-medium hover:text-primary hover:underline">
                    {r.name}
                  </Link>
                  <div className="text-xs text-muted">
                    joined {timeAgo(new Date(r.created_at))}
                    {r.organization_id === u.organizationId && (
                      <>
                        {" "}
                        · <Badge tone="primary">yours</Badge>
                      </>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{r.clients}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.active}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.live}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.built}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.failed ? <Badge tone="danger">{r.failed}</Badge> : 0}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.open_incidents ? <Badge tone="warning">{r.open_incidents}</Badge> : 0}</td>
                <td className="px-4 py-3 text-right">
                  <div className="font-semibold tabular-nums">{usd(r.designCost + r.opsCost)}</div>
                  {r.opsCost > 0 && <div className="text-xs text-muted">ops {usd(r.opsCost)}</div>}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-2">
                    <Link href={`${partnerPath(r.pid)}/settings`} className={buttonClass("ghost", "sm")}>
                      Settings
                    </Link>
                    <Link href={partnerPath(r.pid)} className={buttonClass("secondary", "sm")}>
                      View clients
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-muted">
                  No partners yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-xs text-muted">
        AI cost is an estimate from recorded tokens (designs on Pro, ops agent on Flash). Adding and suspending partners comes next.
      </p>
    </>
  );
}

/** Server-rendered, per request: the clock is read once here, not inside the component body. */
function daysAgo(n: number) {
  return new Date(Date.now() - n * 86_400_000);
}
