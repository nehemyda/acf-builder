import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowDown, ArrowUp, ExternalLink, Search } from "lucide-react";
import { clients, db, formSubmissions, projects, siteEnvironments, sites, and, asc, count, desc, eq, inArray, or, sql } from "@acfb/db";
import { getIndustry, INDUSTRY_OPTIONS } from "@acfb/industries";
import { PIPELINE_COLUMNS, STATUS_LABELS, type ProjectStatus } from "@acfb/shared";
import { Card, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { Pager } from "@/components/pager";
import { PipelineViewToggle } from "@/components/pipeline-view-toggle";
import { parsePage, withParams } from "@/lib/paging";
import { VIEW_COOKIE } from "@/lib/pipeline-view";
import { clientPath } from "@/lib/ids";
import { requireStaff } from "@/lib/session";
import { cn, timeAgo } from "@/lib/utils";

export const metadata = { title: "Pipeline" };

const PATH = "/admin/pipeline";
type Sort = "updated" | "name" | "client" | "stage";
/** Cards per board column before "Show more". */
const BOARD_LIMIT = 20;

const stageOf = (s: ProjectStatus) => PIPELINE_COLUMNS.findIndex((c) => c.statuses.includes(s));
/** Board/stage order as SQL (statuses are code constants, never user input). */
const STAGE_ORDER = sql.raw(
  `case "projects"."status" ${PIPELINE_COLUMNS.flatMap((c, i) => c.statuses.map((s) => `when '${s}' then ${i}`)).join(" ")} else 99 end`,
);

type Row = { p: typeof projects.$inferSelect; clientName: string; agId: string; completeness: number | null };

function baseQuery() {
  return db
    .select({ p: projects, clientName: clients.businessName, agId: clients.agId, completeness: formSubmissions.completeness })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .leftJoin(formSubmissions, and(eq(formSubmissions.projectId, projects.id), eq(formSubmissions.isDraft, true)));
}

/** Search over project, client, industry label and status label — in the database. */
function searchWhere(q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return undefined;
  const like = `%${needle.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const industries = INDUSTRY_OPTIONS.filter((o) => o.label.toLowerCase().includes(needle)).map((o) => o.value);
  const statuses = (Object.keys(STATUS_LABELS) as ProjectStatus[]).filter((s) => STATUS_LABELS[s].toLowerCase().includes(needle));
  return or(
    sql`${projects.name} ilike ${like}`,
    sql`${clients.businessName} ilike ${like}`,
    sql`${clients.agId} ilike ${like}`,
    sql`${clients.customerId} ilike ${like}`,
    sql`${projects.orderId} ilike ${like}`,
    industries.length ? inArray(projects.industry, industries) : undefined,
    statuses.length ? inArray(projects.status, statuses) : undefined,
  );
}

export default async function Pipeline({ searchParams }: PageProps<"/admin/pipeline">) {
  const u = await requireStaff();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const view = one("view") === "list" || one("view") === "board" ? one("view")! : (await cookies()).get(VIEW_COOKIE)?.value === "board" ? "board" : "list";

  const byStatus = await db
    .select({ status: projects.status, n: count() })
    .from(projects)
    .where(eq(projects.organizationId, u.organizationId))
    .groupBy(projects.status);
  const total = byStatus.reduce((n, r) => n + r.n, 0);
  const inColumn = (key: string) => byStatus.filter((r) => PIPELINE_COLUMNS.find((c) => c.key === key)?.statuses.includes(r.status)).reduce((n, r) => n + r.n, 0);
  const toReview = byStatus.find((r) => r.status === "submitted")?.n ?? 0;

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle={toReview > 0 ? `${toReview} CC form${toReview > 1 ? "s" : ""} waiting for review` : `${total} project${total === 1 ? "" : "s"}, by stage.`}
        actions={<PipelineViewToggle view={view} />}
      />
      {view === "list" ? (
        <ListView
          org={u.organizationId}
          pid={u.organizationPid}
          total={total}
          inColumn={inColumn}
          q={one("q") ?? ""}
          stage={one("stage") ?? "all"}
          sort={(["updated", "name", "client", "stage"].includes(one("sort") ?? "") ? one("sort") : "updated") as Sort}
          dir={one("dir") === "asc" ? "asc" : "desc"}
          sp={sp}
        />
      ) : (
        <BoardView org={u.organizationId} pid={u.organizationPid} inColumn={inColumn} more={one("more")} />
      )}
    </>
  );
}

async function BoardView({ org, pid, inColumn, more }: { org: string; pid: string; inColumn: (key: string) => number; more?: string }) {
  const columns = await Promise.all(
    PIPELINE_COLUMNS.map(async (col) => ({
      col,
      items: await baseQuery()
        .where(and(eq(projects.organizationId, org), inArray(projects.status, col.statuses)))
        .orderBy(desc(projects.updatedAt))
        .limit(more === col.key ? 200 : BOARD_LIMIT),
    })),
  );
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4">
      <div className="flex min-w-max gap-4">
        {columns.map(({ col, items }) => {
          const n = inColumn(col.key);
          return (
            <div key={col.key} className="w-72 shrink-0">
              <div className="mb-3 flex items-center justify-between px-1 text-sm font-medium">
                <span>{col.title}</span>
                <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-xs text-muted">{n}</span>
              </div>
              <div className="min-h-32 space-y-3 rounded-xl bg-border/40 p-2">
                {items.map(({ p, clientName, agId, completeness }) => (
                  <Link key={p.id} href={clientPath(pid, agId)} className="block">
                    <Card className="space-y-3 p-3 transition-shadow hover:shadow-md">
                      <div>
                        <div className="text-sm font-semibold leading-snug">{p.name}</div>
                        <div className="text-xs text-muted">
                          {clientName} · {getIndustry(p.industry)?.label ?? "No industry"}
                        </div>
                      </div>
                      <StatusBadge status={p.status} />
                      {(p.status === "draft" || p.status === "changes_requested") && <ProgressBar value={completeness ?? 0} />}
                      <div className="text-xs text-muted">Updated {timeAgo(p.updatedAt)}</div>
                    </Card>
                  </Link>
                ))}
                {items.length === 0 && <div className="py-8 text-center text-xs text-muted">Empty</div>}
                {n > items.length && (
                  <Link
                    href={`${PATH}?view=board&more=${col.key}`}
                    scroll={false}
                    className="block rounded-lg py-2 text-center text-xs font-medium text-primary hover:bg-surface"
                  >
                    Show all {n}
                  </Link>
                )}
                {more === col.key && n > BOARD_LIMIT && (
                  <Link href={`${PATH}?view=board`} scroll={false} className="block py-1 text-center text-xs text-muted hover:text-foreground">
                    Show less
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

async function ListView({
  org,
  pid,
  total,
  inColumn,
  q,
  stage,
  sort,
  dir,
  sp,
}: {
  org: string;
  pid: string;
  total: number;
  inColumn: (key: string) => number;
  q: string;
  stage: string;
  sort: Sort;
  dir: "asc" | "desc";
  sp: Record<string, string | string[] | undefined>;
}) {
  const { page, size, offset } = parsePage(sp);
  const column = PIPELINE_COLUMNS.find((c) => c.key === stage);
  const where = and(eq(projects.organizationId, org), column ? inArray(projects.status, column.statuses) : undefined, searchWhere(q));
  const order = { updated: projects.updatedAt, name: projects.name, client: clients.businessName, stage: STAGE_ORDER }[sort];
  const by = dir === "asc" ? asc : desc;

  const [rows, [{ n: matching } = { n: 0 }]] = await Promise.all([
    baseQuery().where(where).orderBy(by(order), by(projects.updatedAt)).limit(size).offset(offset) as Promise<Row[]>,
    db.select({ n: count() }).from(projects).innerJoin(clients, eq(clients.id, projects.clientId)).where(where),
  ]);

  // Site addresses (staging / live) for the projects on this page only.
  const ids = rows.map((r) => r.p.id);
  const envs = ids.length
    ? await db
        .select({ projectId: sites.projectId, name: siteEnvironments.name, url: siteEnvironments.url })
        .from(siteEnvironments)
        .innerJoin(sites, eq(sites.id, siteEnvironments.siteId))
        .where(inArray(sites.projectId, ids))
    : [];
  const siteOf = (id: string) => envs.find((e) => e.projectId === id && e.name === "live") ?? envs.find((e) => e.projectId === id && e.name === "staging");

  const current = { view: "list", q: q || undefined, stage: stage !== "all" ? stage : undefined, sort, dir, page: String(page) };
  // Changing a filter or sort goes back to page 1.
  const href = (patch: Record<string, string>) => withParams(PATH, current, { ...patch, page: patch.page ?? "1", ...(patch.stage === "all" ? { stage: undefined } : {}) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form action={PATH} className="relative">
          <input type="hidden" name="view" value="list" />
          {stage !== "all" && <input type="hidden" name="stage" value={stage} />}
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Search website, client, order ID, AG-ID…"
            className="h-9 w-64 rounded-lg border border-border bg-surface pl-8 pr-3 text-sm outline-none focus:border-primary"
          />
        </form>
        <div className="flex flex-wrap gap-1">
          {[{ key: "all", title: "All", n: total }, ...PIPELINE_COLUMNS.map((c) => ({ key: c.key, title: c.title, n: inColumn(c.key) }))].map((c) => (
            <Link
              key={c.key}
              href={href({ stage: c.key })}
              className={cn(
                "rounded-full border px-3 py-1 text-xs",
                stage === c.key ? "border-primary bg-primary-soft font-medium text-primary" : "border-border bg-surface text-muted hover:text-foreground",
              )}
            >
              {c.title} <span className="opacity-70">{c.n}</span>
            </Link>
          ))}
        </div>
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-border bg-background text-xs text-muted">
            <tr>
              <SortTh k="name" href={href} sort={sort} dir={dir}>Website (order)</SortTh>
              <SortTh k="client" href={href} sort={sort} dir={dir}>Client (AG-ID)</SortTh>
              <SortTh k="stage" href={href} sort={sort} dir={dir}>Stage</SortTh>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Link</th>
              <SortTh k="updated" href={href} sort={sort} dir={dir} className="text-right">
                Updated
              </SortTh>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, clientName, agId, completeness }) => {
              const site = siteOf(p.id);
              return (
                <tr key={p.id} className="border-b border-border last:border-0 hover:bg-background">
                  <td className="px-3 py-2.5">
                    <Link href={clientPath(pid, agId)} className="font-medium hover:text-primary hover:underline">
                      {p.name}
                    </Link>
                    <div className="text-xs text-muted">
                      <span className="font-mono">{p.orderId}</span> · {getIndustry(p.industry)?.label ?? "No industry"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-muted">
                    <Link href={clientPath(pid, agId)} className="hover:text-primary hover:underline">
                      {clientName}
                    </Link>
                    <div className="font-mono text-xs">{agId}</div>
                  </td>
                  <td className="px-3 py-2.5 text-muted">{PIPELINE_COLUMNS[stageOf(p.status)]?.title ?? "—"}</td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={p.status} />
                    {(p.status === "draft" || p.status === "changes_requested") && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <ProgressBar value={completeness ?? 0} className="w-24" />
                        <span className="text-xs text-muted">{completeness ?? 0}%</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {site ? (
                      <a href={site.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                        {site.name === "live" ? "Live" : "Staging"} <ExternalLink size={11} />
                      </a>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs text-muted">{timeAgo(p.updatedAt)}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-sm text-muted">
                  No projects match.{" "}
                  <Link href={`${PATH}?view=list`} className="text-primary hover:underline">
                    Clear filters
                  </Link>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={page} size={size} total={matching} href={(n) => href({ page: String(n) })} className="mt-0" />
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
