import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowDown, ArrowUp, Mail, Phone, Search, Settings } from "lucide-react";
import { clients, db, projects, and, asc, count, desc, eq, or, sql } from "@acfb/db";
import { isAdmin } from "@acfb/shared";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CopyId } from "@/components/copy-id";
import { Pager } from "@/components/pager";
import { ClientsViewToggle } from "@/components/pipeline-view-toggle";
import { buttonClass, Card, PageHeader, StatusBadge } from "@/components/ui";
import { clientPath } from "@/lib/ids";
import { staffNext } from "@/lib/next-step";
import { parsePage, withParams } from "@/lib/paging";
import { partnerScope } from "@/lib/partner";
import { CLIENTS_VIEW_COOKIE } from "@/lib/pipeline-view";
import { cn, timeAgo } from "@/lib/utils";
import { NewClientButton } from "../new-client-form";
import { PidEditor } from "../pid-form";

export const metadata = { title: "Clients" };
export const dynamic = "force-dynamic";

type Sort = "name" | "contact" | "status" | "added";
type Row = { c: typeof clients.$inferSelect; p: Pick<typeof projects.$inferSelect, "orderId" | "name" | "status" | "updatedAt"> | null };

/**
 * A partner's clients. One client = one business with one website (order): its AG-ID, order ID,
 * status and contact. A second website for the same business is a separate client + order.
 */
export default async function PartnerClientsPage({ params, searchParams }: PageProps<"/admin/partners/[pid]">) {
  const { pid: pidParam } = await params;
  const { u, org, own, read } = await partnerScope(pidParam);
  const pid = org.pid;
  const base = `/admin/partners/${pid}`;
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const view = one("view") === "cards" || one("view") === "list" ? one("view")! : (await cookies()).get(CLIENTS_VIEW_COOKIE)?.value === "cards" ? "cards" : "list";
  const q = one("q") ?? "";
  const sort = (["name", "contact", "status", "added"].includes(one("sort") ?? "") ? one("sort") : "added") as Sort;
  const dir = one("dir") === "asc" ? "asc" : "desc";
  const { page, size, offset } = parsePage(sp);

  // Filter, sort and page in the database.
  const needle = q.trim();
  const like = `%${needle.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const where = and(
    eq(clients.organizationId, org.id),
    needle
      ? or(
          sql`${clients.businessName} ilike ${like}`,
          sql`${clients.agId} ilike ${like}`,
          sql`${clients.customerId} ilike ${like}`,
          sql`${clients.contactName} ilike ${like}`,
          sql`${clients.contactEmail} ilike ${like}`,
          sql`${clients.contactPhone} ilike ${like}`,
          sql`${projects.name} ilike ${like}`,
          sql`${projects.orderId} ilike ${like}`,
        )
      : undefined,
  );
  const order = { name: clients.businessName, contact: clients.contactName, status: projects.status, added: clients.createdAt }[sort];
  const by = dir === "asc" ? asc : desc;
  const { list, matching, totalClients } = await read(async () => {
    const [list, [{ n: matching } = { n: 0 }], [{ n: totalClients } = { n: 0 }]] = await Promise.all([
      db
        .select({ c: clients, p: { orderId: projects.orderId, name: projects.name, status: projects.status, updatedAt: projects.updatedAt } })
        .from(clients)
        .leftJoin(projects, eq(projects.clientId, clients.id))
        .where(where)
        .orderBy(by(order), desc(clients.createdAt))
        .limit(size)
        .offset(offset),
      db.select({ n: count() }).from(clients).leftJoin(projects, eq(projects.clientId, clients.id)).where(where),
      db.select({ n: count() }).from(clients).where(eq(clients.organizationId, org.id)),
    ]);
    return { list: list as Row[], matching, totalClients };
  });
  const current = { view, q: q || undefined, sort, dir, page: String(page) };
  const href = (patch: Record<string, string>) => withParams(base, current, { page: "1", ...patch });
  // Super admin looking at another partner: read-only, no links into that partner's websites.
  const open = (r: Row) => (own ? clientPath(pid, r.c.agId) : null);

  return (
    <>
      {u.role === "super_admin" && <Breadcrumbs items={[{ label: "Partners", href: "/admin/partners" }, { label: `${org.name} (${pid})` }]} />}
      <PageHeader
        title={own ? "Clients" : `${org.name} — clients`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {u.role === "super_admin" ? <PidEditor orgId={org.id} pid={pid} /> : <CopyId id={pid} label="PID" />}
            <span>
              {totalClients} client{totalClients === 1 ? "" : "s"}. One client = one website (order).
              {!own && " Read-only view."}
            </span>
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            <ClientsViewToggle view={view} path={base} />
            {(own || u.role === "super_admin") && (
              <Link href={`${base}/settings`} className={buttonClass("secondary")}>
                <Settings size={16} /> Settings
              </Link>
            )}
            {own && isAdmin(u.role) && <NewClientButton />}
          </div>
        }
      />

      <form action={base} className="relative mb-4 w-fit">
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="dir" value={dir} />
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, AG-ID, order ID, customer ID…"
          className="h-9 w-80 max-w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-sm outline-none focus:border-primary"
        />
      </form>

      {list.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted">
          {totalClients === 0 ? "No clients yet." : "No clients match."}{" "}
          {q && (
            <Link href={`${base}?view=${view}`} className="text-primary hover:underline">
              Clear search
            </Link>
          )}
        </Card>
      ) : view === "cards" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((r) => {
            const to = open(r);
            return (
              <Card key={r.c.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {to ? (
                      <Link href={to} className="font-semibold hover:text-primary hover:underline">
                        {r.c.businessName}
                      </Link>
                    ) : (
                      <span className="font-semibold">{r.c.businessName}</span>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <CopyId id={r.c.agId} /> {r.p && <span className="font-mono">{r.p.orderId}</span>}
                    </div>
                  </div>
                  {r.p && <StatusBadge status={r.p.status} />}
                </div>
                {r.p && <div className="text-xs text-muted">Next: {staffNext(r.p.status).text}</div>}
                <Contact c={r.c} />
                {to && (
                  <Link href={to} className={buttonClass("secondary", "sm", "mt-auto w-full")}>
                    View details
                  </Link>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-border bg-background text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">AG-ID</th>
                <SortTh k="name" href={href} sort={sort} dir={dir}>
                  Business
                </SortTh>
                <th className="px-3 py-2 font-medium">Order</th>
                <SortTh k="status" href={href} sort={sort} dir={dir}>
                  Status
                </SortTh>
                <SortTh k="contact" href={href} sort={sort} dir={dir}>
                  Contact
                </SortTh>
                <SortTh k="added" href={href} sort={sort} dir={dir}>
                  Added
                </SortTh>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const to = open(r);
                return (
                  <tr key={r.c.id} className="border-b border-border align-top last:border-0 hover:bg-background">
                    <td className="whitespace-nowrap px-3 py-3">
                      <CopyId id={r.c.agId} />
                      {r.c.customerId && <div className="mt-1 text-xs text-muted">Customer {r.c.customerId}</div>}
                    </td>
                    <td className="px-3 py-3">
                      {to ? (
                        <Link href={to} className="font-medium hover:text-primary hover:underline">
                          {r.c.businessName}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.c.businessName}</span>
                      )}
                      {r.p && r.p.name !== r.c.businessName && <div className="text-xs text-muted">{r.p.name}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{r.p?.orderId ?? "—"}</td>
                    <td className="px-3 py-3">
                      {r.p ? (
                        <>
                          <StatusBadge status={r.p.status} />
                          <div className="mt-1 text-xs text-muted">{staffNext(r.p.status).text}</div>
                        </>
                      ) : (
                        <span className="text-xs text-muted">No order</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Contact c={r.c} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-muted">{timeAgo(r.c.createdAt)}</td>
                    <td className="px-3 py-3 text-right">
                      {to && (
                        <Link href={to} className={buttonClass("secondary", "sm")}>
                          View details
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} size={size} total={matching} href={(n) => href({ page: String(n) })} />
    </>
  );
}

function Contact({ c }: { c: typeof clients.$inferSelect }) {
  return (
    <div className="space-y-0.5 text-sm">
      <div>{c.contactName ?? "—"}</div>
      {c.contactEmail && (
        <a href={`mailto:${c.contactEmail}`} className="flex items-center gap-1 text-xs text-muted hover:text-primary">
          <Mail size={11} /> {c.contactEmail}
        </a>
      )}
      {c.contactPhone && (
        <a href={`tel:${c.contactPhone}`} className="flex items-center gap-1 text-xs text-muted hover:text-primary">
          <Phone size={11} /> {c.contactPhone}
        </a>
      )}
    </div>
  );
}

function SortTh({ k, href, sort, dir, children, className }: { k: Sort; href: (p: Record<string, string>) => string; sort: Sort; dir: "asc" | "desc"; children: React.ReactNode; className?: string }) {
  return (
    <th className={cn("px-3 py-2 font-medium", className)}>
      <Link href={href({ sort: k, dir: sort === k && dir === "desc" ? "asc" : "desc" })} className="inline-flex items-center gap-1 hover:text-foreground">
        {children}
        {sort === k && (dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </Link>
    </th>
  );
}
