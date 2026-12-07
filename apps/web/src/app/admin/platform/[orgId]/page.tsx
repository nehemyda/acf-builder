import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";
import { clients, db, memberships, organizations, projects, user, and, count, desc, eq, ne, or, sql } from "@acfb/db";
import { estimateCost } from "@acfb/db/usage";
import { ROLE_LABELS, type ProjectStatus } from "@acfb/shared";
import { Pager } from "@/components/pager";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { parsePage, withParams } from "@/lib/paging";
import { platformScope } from "@/lib/platform";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Agency" };
export const dynamic = "force-dynamic";

interface Overview {
  organization_id: string;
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

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

export default async function AgencyPage({ params, searchParams }: PageProps<"/admin/platform/[orgId]">) {
  const { orgId } = await params;
  const { read } = await platformScope(orgId);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const { page, size, offset } = parsePage(sp);

  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const needle = q.trim();
  const like = `%${needle.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const where = and(
    eq(clients.organizationId, orgId),
    needle
      ? or(
          sql`${clients.businessName} ilike ${like}`,
          sql`${clients.contactName} ilike ${like}`,
          sql`exists (select 1 from ${projects} where ${projects.clientId} = ${clients.id} and ${projects.name} ilike ${like})`,
        )
      : undefined,
  );

  const data = await read(async () => {
    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    if (!org) return null;
    const [ov, list, [{ n: total } = { n: 0 }], team] = await Promise.all([
      db.execute(sql`select * from acfb_platform_overview(${since30.toISOString()}::timestamptz)`),
      db
        .select({
          c: clients,
          // Correlated subqueries spelled out: drizzle leaves columns unqualified inside select fields.
          websites: sql<number>`(select count(*)::int from projects p where p.client_id = clients.id)`,
          live: sql<number>`(select count(*)::int from projects p where p.client_id = clients.id and p.status = 'live')`,
          lastActive: sql<string | null>`(select max(p.updated_at) from projects p where p.client_id = clients.id)`,
          latest: sql<ProjectStatus | null>`(select p.status from projects p where p.client_id = clients.id order by p.updated_at desc limit 1)`,
        })
        .from(clients)
        .where(where)
        .orderBy(desc(clients.createdAt))
        .limit(size)
        .offset(offset),
      db.select({ n: count() }).from(clients).where(where),
      db
        .select({ id: user.id, name: user.name, role: memberships.role, since: memberships.createdAt })
        .from(memberships)
        .innerJoin(user, eq(user.id, memberships.userId))
        .where(and(eq(memberships.organizationId, orgId), ne(memberships.role, "client")))
        .orderBy(memberships.createdAt),
    ]);
    const o = (ov.rows as unknown as Overview[]).find((r) => r.organization_id === orgId);
    return { org, o, list, total, team };
  });
  if (!data) notFound();
  const { org, o, list, total, team } = data;
  const cost = o ? estimateCost("pro", Number(o.design_in), Number(o.design_out)) + estimateCost("flash", Number(o.ops_in), Number(o.ops_out)) : 0;
  const base = `/admin/platform/${orgId}`;
  const href = (n: number) => withParams(base, { q: q || undefined }, { page: n });

  return (
    <>
      <Link href="/admin/platform" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={14} /> Platform
      </Link>
      <PageHeader title={org.name} subtitle={`${org.slug} · joined ${timeAgo(org.createdAt)} · read-only view`} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Clients" value={String(o?.clients ?? 0)} />
        <Stat label="Active projects" value={String(o?.active ?? 0)} hint={`${o?.projects ?? 0} in total`} />
        <Stat label="Sites live" value={String(o?.live ?? 0)} hint={`${o?.built ?? 0} built in 30 days`} />
        <Stat label="Failed now" value={String(o?.failed ?? 0)} />
        <Stat label="Open incidents" value={String(o?.open_incidents ?? 0)} />
        <Stat label="AI cost (30 days)" value={`$${cost.toFixed(2)}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Clients</h2>
            <form action={base} className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Search clients or websites…"
                className="h-9 w-64 max-w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-sm outline-none focus:border-primary"
              />
            </form>
          </div>
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-border bg-background text-xs text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Client</th>
                  <th className="px-4 py-2 text-right font-medium">Websites</th>
                  <th className="px-4 py-2 text-right font-medium">Live</th>
                  <th className="px-4 py-2 font-medium">Latest status</th>
                  <th className="px-4 py-2 text-right font-medium">Last active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.map((r) => (
                  <tr key={r.c.id} className="hover:bg-background">
                    <td className="px-4 py-3">
                      <Link href={`${base}/clients/${r.c.id}`} className="font-medium hover:text-primary hover:underline">
                        {r.c.businessName}
                      </Link>
                      <div className="text-xs text-muted">{r.c.contactName ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.websites}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.live}</td>
                    <td className="px-4 py-3">{r.latest ? <StatusBadge status={r.latest} /> : <span className="text-xs text-muted">No websites</span>}</td>
                    <td className="px-4 py-3 text-right text-xs text-muted">{r.lastActive ? timeAgo(new Date(r.lastActive)) : "—"}</td>
                  </tr>
                ))}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      {q ? "No clients match." : "No clients yet."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
          <Pager page={page} size={size} total={total} href={href} />
        </div>

        <Card className="h-fit space-y-2 p-4 text-sm">
          <div className="font-semibold">Team</div>
          {team.length === 0 ? (
            <p className="text-muted">No staff.</p>
          ) : (
            <ul className="space-y-2">
              {team.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{m.name}</span>
                  <Badge tone={m.role === "super_admin" || m.role === "admin" ? "primary" : "neutral"}>{ROLE_LABELS[m.role]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
