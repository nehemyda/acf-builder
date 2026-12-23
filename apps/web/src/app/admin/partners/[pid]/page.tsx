import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowDown, ArrowUp, Mail, Phone, Search, Settings } from "lucide-react";
import { clients, db, projects, and, asc, count, desc, eq, inArray, notInArray, or, sql, type SQL } from "@acfb/db";
import { isAdmin } from "@acfb/shared";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CopyId } from "@/components/copy-id";
import { Pager } from "@/components/pager";
import { ClientsViewToggle } from "@/components/pipeline-view-toggle";
import { Badge, buttonClass, Card, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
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
type Row = {
  c: typeof clients.$inferSelect;
  p: Pick<typeof projects.$inferSelect, "orderId" | "name" | "status" | "updatedAt"> | null;
  /** How much of the CC form is filled in (latest version), 0–100. */
  form: number | null;
};

/**
 * Leads = clients from the partner's public CC form, by stage: Started (filling in the form),
 * Submitted (waiting for the partner's review) and Converted (approved: the website is under way).
 */
type Stage = "all" | "started" | "submitted" | "converted";
const SUBMITTED = ["submitted", "in_review", "changes_requested"] as const;
const stageWhere = (s: Stage): SQL | undefined =>
  s === "started"
    ? eq(projects.status, "draft")
    : s === "submitted"
      ? inArray(projects.status, [...SUBMITTED])
      : s === "converted"
        ? notInArray(projects.status, ["draft", ...SUBMITTED, "rejected"])
        : undefined;
const STAGES: { k: Stage; label: string }[] = [
  { k: "all", label: "All leads" },
  { k: "started", label: "Started" },
  { k: "submitted", label: "Submitted" },
  { k: "converted", label: "Converted" },
];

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
  const tab = one("tab") === "leads" ? "leads" : "all";
  const stage = (STAGES.some((s) => s.k === one("stage")) ? one("stage") : "all") as Stage;
  const sort = (["name", "contact", "status", "added"].includes(one("sort") ?? "") ? one("sort") : "added") as Sort;
  const dir = one("dir") === "asc" ? "asc" : "desc";
  const { page, size, offset } = parsePage(sp);

  // Filter, sort and page in the database.
  const needle = q.trim();
  const like = `%${needle.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const where = and(
    eq(clients.organizationId, org.id),
    tab === "leads" ? and(eq(clients.source, "cc_form"), stageWhere(stage)) : undefined,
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
  // Latest CC form version of the website (raw SQL: drizzle leaves correlated columns unqualified).
  const form = sql<number | null>`(select fs.completeness from form_submissions fs where fs.project_id = "projects"."id" order by fs.version desc, fs.created_at desc limit 1)`;
  const { list, matching, totalClients, leadCounts } = await read(async () => {
    const [list, [{ n: matching } = { n: 0 }], [{ n: totalClients } = { n: 0 }], leadCounts] = await Promise.all([
      db
        .select({ c: clients, p: { orderId: projects.orderId, name: projects.name, status: projects.status, updatedAt: projects.updatedAt }, form })
        .from(clients)
        .leftJoin(projects, eq(projects.clientId, clients.id))
        .where(where)
        .orderBy(by(order), desc(clients.createdAt))
        .limit(size)
        .offset(offset),
      db.select({ n: count() }).from(clients).leftJoin(projects, eq(projects.clientId, clients.id)).where(where),
      db.select({ n: count() }).from(clients).where(eq(clients.organizationId, org.id)),
      // Leads per stage, for the tab counts.
      db
        .select({ status: projects.status, n: count() })
        .from(clients)
        .innerJoin(projects, eq(projects.clientId, clients.id))
        .where(and(eq(clients.organizationId, org.id), eq(clients.source, "cc_form")))
        .groupBy(projects.status),
    ]);
    return { list: list as Row[], matching, totalClients, leadCounts };
  });
  const stageCount = (s: Stage) =>
    leadCounts
      .filter((r) =>
        s === "all"
          ? true
          : s === "started"
            ? r.status === "draft"
            : s === "submitted"
              ? (SUBMITTED as readonly string[]).includes(r.status)
              : !["draft", ...SUBMITTED, "rejected"].includes(r.status),
      )
      .reduce((a, r) => a + r.n, 0);
  const current = { view, q: q || undefined, sort, dir, page: String(page), tab: tab === "leads" ? "leads" : undefined, stage: tab === "leads" && stage !== "all" ? stage : undefined };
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

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border">
        {(
          [
            { k: "all", label: "All clients", n: totalClients },
            { k: "leads", label: "Leads", n: stageCount("all") },
          ] as const
        ).map((t) => (
          <Link
            key={t.k}
            href={withParams(base, { view, sort, dir }, { tab: t.k === "leads" ? "leads" : "", page: "1" })}
            aria-current={tab === t.k ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-1 pb-2 text-sm font-medium",
              tab === t.k ? "border-primary text-foreground" : "border-transparent text-muted hover:text-foreground",
            )}
          >
            {t.label} <span className="ml-1 rounded-full bg-background px-1.5 py-0.5 text-xs text-muted">{t.n}</span>
          </Link>
        ))}
      </div>
      {tab === "leads" && (
        <div className="mb-4 space-y-3">
          <p className="text-sm text-muted">
            People who started this partner&apos;s public CC form. <strong className="font-medium text-foreground">Started</strong>: still filling it in.{" "}
            <strong className="font-medium text-foreground">Submitted</strong>: waiting for your review. <strong className="font-medium text-foreground">Converted</strong>:
            approved, the website is under way.
          </p>
          <div className="flex flex-wrap gap-2">
            {STAGES.map((s) => (
              <Link
                key={s.k}
                href={href({ stage: s.k === "all" ? "" : s.k })}
                aria-current={stage === s.k ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm",
                  stage === s.k ? "border-primary bg-primary-soft font-medium text-primary" : "border-border bg-surface text-muted hover:text-foreground",
                )}
              >
                {s.label} <span className="ml-1 text-xs">{stageCount(s.k)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <form action={base} className="relative mb-4 w-fit">
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="dir" value={dir} />
        {tab === "leads" && <input type="hidden" name="tab" value="leads" />}
        {tab === "leads" && stage !== "all" && <input type="hidden" name="stage" value={stage} />}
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
          {tab === "leads" && !q ? `No leads${stage === "all" ? "" : " at this stage"} yet. Share the CC form link from Partner settings.` : totalClients === 0 ? "No clients yet." : "No clients match."}{" "}
          {q && (
            <Link href={withParams(base, { view, tab: tab === "leads" ? "leads" : undefined, stage: stage === "all" ? undefined : stage }, {})} className="text-primary hover:underline">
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
                {r.c.source === "cc_form" && <LeadInfo row={r} />}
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
                      {r.c.source === "cc_form" && (
                        <div className="mt-1 w-40">
                          <LeadInfo row={r} />
                        </div>
                      )}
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

/** "CC form" badge and how much of the form is filled in, for clients that came in as leads. */
function LeadInfo({ row }: { row: Row }) {
  const pct = row.form ?? 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-xs text-muted">
        <Badge tone="primary">CC form</Badge>
        <span className="tabular-nums">{pct}% filled</span>
      </div>
      {row.p?.status === "draft" && <ProgressBar value={pct} className="h-1.5" />}
    </div>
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
