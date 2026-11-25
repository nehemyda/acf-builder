import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowDown, ArrowUp, ExternalLink, Search } from "lucide-react";
import { clients, db, formSubmissions, projects, siteEnvironments, sites, and, desc, eq, inArray } from "@acfb/db";
import { getIndustry } from "@acfb/industries";
import { PIPELINE_COLUMNS, STATUS_LABELS, type ProjectStatus } from "@acfb/shared";
import { Card, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { PipelineViewToggle } from "@/components/pipeline-view-toggle";
import { VIEW_COOKIE } from "@/lib/pipeline-view";
import { requireStaff } from "@/lib/session";
import { cn, timeAgo } from "@/lib/utils";

export const metadata = { title: "Pipeline" };

type Sort = "updated" | "name" | "client" | "stage";

export default async function Pipeline({ searchParams }: PageProps<"/admin">) {
  const u = await requireStaff();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const view = one("view") === "list" || one("view") === "board" ? one("view")! : (await cookies()).get(VIEW_COOKIE)?.value === "board" ? "board" : "list"; // list unless Board was picked

  const rows = await db
    .select({ p: projects, clientName: clients.businessName, completeness: formSubmissions.completeness })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .leftJoin(formSubmissions, and(eq(formSubmissions.projectId, projects.id), eq(formSubmissions.isDraft, true)))
    .where(eq(projects.organizationId, u.organizationId))
    .orderBy(desc(projects.updatedAt));

  const toReview = rows.filter((r) => r.p.status === "submitted").length;
  const stageOf = (s: ProjectStatus) => PIPELINE_COLUMNS.findIndex((c) => c.statuses.includes(s));

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle={toReview > 0 ? `${toReview} CC form${toReview > 1 ? "s" : ""} waiting for review` : `${rows.length} project${rows.length === 1 ? "" : "s"}, by stage.`}
        actions={<PipelineViewToggle view={view} />}
      />
      {view === "list" ? (
        <ListView rows={rows} stageOf={stageOf} q={one("q") ?? ""} stage={one("stage") ?? "all"} sort={(one("sort") as Sort) ?? "updated"} dir={one("dir") === "asc" ? "asc" : "desc"} />
      ) : (
        <BoardView rows={rows} />
      )}
    </>
  );
}

type Row = { p: typeof projects.$inferSelect; clientName: string; completeness: number | null };

function BoardView({ rows }: { rows: Row[] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4">
      <div className="flex min-w-max gap-4">
        {PIPELINE_COLUMNS.map((col) => {
          const items = rows.filter((r) => col.statuses.includes(r.p.status));
          return (
            <div key={col.key} className="w-72 shrink-0">
              <div className="mb-3 flex items-center justify-between px-1 text-sm font-medium">
                <span>{col.title}</span>
                <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-xs text-muted">{items.length}</span>
              </div>
              <div className="min-h-32 space-y-3 rounded-xl bg-border/40 p-2">
                {items.map(({ p, clientName, completeness }) => (
                  <Link key={p.id} href={`/admin/projects/${p.id}`} className="block">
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
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

async function ListView({ rows, stageOf, q, stage, sort, dir }: { rows: Row[]; stageOf: (s: ProjectStatus) => number; q: string; stage: string; sort: Sort; dir: "asc" | "desc" }) {
  // Site addresses (staging / live) for every project, in one query.
  const ids = rows.map((r) => r.p.id);
  const envs = ids.length
    ? await db
        .select({ projectId: sites.projectId, name: siteEnvironments.name, url: siteEnvironments.url })
        .from(siteEnvironments)
        .innerJoin(sites, eq(sites.id, siteEnvironments.siteId))
        .where(inArray(sites.projectId, ids))
    : [];
  const siteOf = (id: string) => envs.find((e) => e.projectId === id && e.name === "live") ?? envs.find((e) => e.projectId === id && e.name === "staging");

  const needle = q.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (stage !== "all" && PIPELINE_COLUMNS[stageOf(r.p.status)]?.key !== stage) return false;
    if (!needle) return true;
    return [r.p.name, r.clientName, getIndustry(r.p.industry)?.label ?? "", STATUS_LABELS[r.p.status]].some((s) => s.toLowerCase().includes(needle));
  });
  const cmp: Record<Sort, (a: Row, b: Row) => number> = {
    updated: (a, b) => a.p.updatedAt.getTime() - b.p.updatedAt.getTime(),
    name: (a, b) => a.p.name.localeCompare(b.p.name),
    client: (a, b) => a.clientName.localeCompare(b.clientName),
    stage: (a, b) => stageOf(a.p.status) - stageOf(b.p.status) || a.p.updatedAt.getTime() - b.p.updatedAt.getTime(),
  };
  const sorted = [...filtered].sort((a, b) => (dir === "asc" ? 1 : -1) * (cmp[sort] ?? cmp.updated)(a, b));

  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ view: "list", ...(q ? { q } : {}), ...(stage !== "all" ? { stage } : {}), sort, dir, ...patch });
    if (p.get("stage") === "all") p.delete("stage");
    if (!p.get("q")) p.delete("q");
    return `/admin?${p}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form action="/admin" className="relative">
          <input type="hidden" name="view" value="list" />
          {stage !== "all" && <input type="hidden" name="stage" value={stage} />}
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Search projects, clients…"
            className="h-9 w-64 rounded-lg border border-border bg-surface pl-8 pr-3 text-sm outline-none focus:border-primary"
          />
        </form>
        <div className="flex flex-wrap gap-1">
          {[{ key: "all", title: "All", n: rows.length }, ...PIPELINE_COLUMNS.map((c) => ({ key: c.key, title: c.title, n: rows.filter((r) => c.statuses.includes(r.p.status)).length }))].map((c) => (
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
              <SortTh k="name" href={href} sort={sort} dir={dir}>Project</SortTh>
              <SortTh k="client" href={href} sort={sort} dir={dir}>Client</SortTh>
              <SortTh k="stage" href={href} sort={sort} dir={dir}>Stage</SortTh>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Website</th>
              <SortTh k="updated" href={href} sort={sort} dir={dir} className="text-right">
                Updated
              </SortTh>
            </tr>
          </thead>
          <tbody>
            {sorted.map(({ p, clientName, completeness }) => {
              const site = siteOf(p.id);
              return (
                <tr key={p.id} className="border-b border-border last:border-0 hover:bg-background">
                  <td className="px-3 py-2.5">
                    <Link href={`/admin/projects/${p.id}`} className="font-medium hover:text-primary hover:underline">
                      {p.name}
                    </Link>
                    <div className="text-xs text-muted">{getIndustry(p.industry)?.label ?? "No industry"}</div>
                  </td>
                  <td className="px-3 py-2.5 text-muted">{clientName}</td>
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
            {sorted.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-sm text-muted">
                  No projects match.{" "}
                  <Link href="/admin?view=list" className="text-primary hover:underline">
                    Clear filters
                  </Link>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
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
