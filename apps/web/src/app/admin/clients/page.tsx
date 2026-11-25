import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowDown, ArrowUp, Mail, Phone, Search } from "lucide-react";
import { clients, db, projects, desc, eq } from "@acfb/db";
import { isAdmin, type ProjectStatus } from "@acfb/shared";
import { ClientsViewToggle } from "@/components/pipeline-view-toggle";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { CLIENTS_VIEW_COOKIE } from "@/lib/pipeline-view";
import { requireStaff } from "@/lib/session";
import { cn, timeAgo } from "@/lib/utils";
import { NewClientButton } from "./new-client-form";

export const metadata = { title: "Clients" };

type Sort = "name" | "contact" | "projects" | "added";
type Proj = { id: string; name: string; status: ProjectStatus; updatedAt: Date };
type Row = { c: typeof clients.$inferSelect; projects: Proj[] };

export default async function ClientsPage({ searchParams }: PageProps<"/admin/clients">) {
  const u = await requireStaff();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const view = one("view") === "cards" || one("view") === "list" ? one("view")! : (await cookies()).get(CLIENTS_VIEW_COOKIE)?.value === "cards" ? "cards" : "list";
  const q = one("q") ?? "";
  const sort = (["name", "contact", "projects", "added"].includes(one("sort") ?? "") ? one("sort") : "added") as Sort;
  const dir = one("dir") === "asc" ? "asc" : "desc";

  const list = await db.select().from(clients).where(eq(clients.organizationId, u.organizationId)).orderBy(desc(clients.createdAt));
  const projs = await db
    .select({ id: projects.id, name: projects.name, status: projects.status, updatedAt: projects.updatedAt, clientId: projects.clientId })
    .from(projects)
    .where(eq(projects.organizationId, u.organizationId))
    .orderBy(desc(projects.updatedAt));
  const rows: Row[] = list.map((c) => ({ c, projects: projs.filter((p) => p.clientId === c.id) }));

  const needle = q.trim().toLowerCase();
  const filtered = rows.filter(
    (r) => !needle || [r.c.businessName, r.c.contactName ?? "", r.c.contactEmail ?? "", r.c.contactPhone ?? "", ...r.projects.map((p) => p.name)].some((s) => s.toLowerCase().includes(needle)),
  );
  const cmp: Record<Sort, (a: Row, b: Row) => number> = {
    name: (a, b) => a.c.businessName.localeCompare(b.c.businessName),
    contact: (a, b) => (a.c.contactName ?? "").localeCompare(b.c.contactName ?? ""),
    projects: (a, b) => a.projects.length - b.projects.length,
    added: (a, b) => a.c.createdAt.getTime() - b.c.createdAt.getTime(),
  };
  const sorted = [...filtered].sort((a, b) => (dir === "asc" ? 1 : -1) * cmp[sort](a, b));
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ view, ...(q ? { q } : {}), sort, dir, ...patch });
    return `/admin/clients?${p}`;
  };

  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={`${rows.length} business${rows.length === 1 ? "" : "es"} you build websites for. Each gets a login to the client portal.`}
        actions={
          <div className="flex items-center gap-2">
            <ClientsViewToggle view={view} />
            {isAdmin(u.role) && <NewClientButton />}
          </div>
        }
      />

      <form action="/admin/clients" className="relative mb-4 w-fit">
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="dir" value={dir} />
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          name="q"
          defaultValue={q}
          placeholder="Search clients, contacts, projects…"
          className="h-9 w-72 max-w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-sm outline-none focus:border-primary"
        />
      </form>

      {sorted.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted">
          {rows.length === 0 ? "No clients yet." : "No clients match."}{" "}
          {q && (
            <Link href={`/admin/clients?view=${view}`} className="text-primary hover:underline">
              Clear search
            </Link>
          )}
        </Card>
      ) : view === "cards" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map((r) => (
            <Card key={r.c.id} className="space-y-3 p-4">
              <div>
                <div className="font-semibold">{r.c.businessName}</div>
                <div className="text-xs text-muted">Added {timeAgo(r.c.createdAt)}</div>
              </div>
              <Contact c={r.c} />
              <Projects list={r.projects} />
            </Card>
          ))}
        </div>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-border bg-background text-xs text-muted">
              <tr>
                <SortTh k="name" href={href} sort={sort} dir={dir}>
                  Business
                </SortTh>
                <SortTh k="contact" href={href} sort={sort} dir={dir}>
                  Contact
                </SortTh>
                <SortTh k="projects" href={href} sort={sort} dir={dir}>
                  Projects
                </SortTh>
                <SortTh k="added" href={href} sort={sort} dir={dir} className="text-right">
                  Added
                </SortTh>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.c.id} className="border-b border-border align-top last:border-0 hover:bg-background">
                  <td className="px-3 py-3 font-medium">{r.c.businessName}</td>
                  <td className="px-3 py-3">
                    <Contact c={r.c} />
                  </td>
                  <td className="px-3 py-3">
                    <Projects list={r.projects} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right text-xs text-muted">{timeAgo(r.c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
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

function Projects({ list }: { list: Proj[] }) {
  if (!list.length) return <span className="text-xs text-muted">No projects yet</span>;
  return (
    <ul className="space-y-1.5">
      {list.slice(0, 4).map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/projects/${p.id}`} className="text-sm hover:text-primary hover:underline">
            {p.name}
          </Link>
          <StatusBadge status={p.status} />
        </li>
      ))}
      {list.length > 4 && <li className="text-xs text-muted">+{list.length - 4} more</li>}
    </ul>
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
