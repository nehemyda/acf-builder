import Link from "next/link";
import { Search } from "lucide-react";
import { auditLogs, db, projects, user, and, count, desc, eq, or, sql } from "@acfb/db";
import { describeAudit } from "@/components/history";
import { Pager } from "@/components/pager";
import { Badge, Card, PageHeader } from "@/components/ui";
import { parsePage, withParams } from "@/lib/paging";
import { requireStaff } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata = { title: "Activity" };

const PATH = "/admin/activity";
const ACTORS = [
  { key: "all", label: "Everyone" },
  { key: "user", label: "People" },
  { key: "system", label: "System" },
  { key: "ai_agent", label: "AI agent" },
] as const;

export default async function ActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  const u = await requireStaff();
  const sp = await searchParams;
  const { page, size, offset } = parsePage(sp, 50);
  const actor = ACTORS.some((a) => a.key === sp.actor) ? (sp.actor as (typeof ACTORS)[number]["key"]) : "all";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;

  const where = and(
    eq(auditLogs.organizationId, u.organizationId),
    actor !== "all" ? eq(auditLogs.actorType, actor) : undefined,
    q ? or(sql`${auditLogs.action} ilike ${like}`, sql`${projects.name} ilike ${like}`, sql`${user.name} ilike ${like}`) : undefined,
  );
  // entity_id is text (it can point at any entity), so cast the uuid to compare.
  const projectJoin = and(eq(auditLogs.entityType, "project"), sql`${projects.id}::text = ${auditLogs.entityId}`);

  const [rows, [{ n: total } = { n: 0 }]] = await Promise.all([
    db
      .select({ a: auditLogs, actorName: user.name, projectName: projects.name })
      .from(auditLogs)
      .leftJoin(user, eq(user.id, auditLogs.actorId))
      .leftJoin(projects, projectJoin)
      .where(where)
      .orderBy(desc(auditLogs.createdAt))
      .limit(size)
      .offset(offset),
    db.select({ n: count() }).from(auditLogs).leftJoin(user, eq(user.id, auditLogs.actorId)).leftJoin(projects, projectJoin).where(where),
  ]);
  const current = { actor: actor !== "all" ? actor : undefined, q: q || undefined, page: String(page) };

  return (
    <>
      <PageHeader title="Activity" subtitle="Append-only audit log — every action by people, the system and the AI agents." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form action={PATH} className="relative">
          {actor !== "all" && <input type="hidden" name="actor" value={actor} />}
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Search project, person or action…"
            className="h-9 w-72 max-w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-sm outline-none focus:border-primary"
          />
        </form>
        <div className="flex flex-wrap gap-1">
          {ACTORS.map((a) => (
            <Link
              key={a.key}
              href={withParams(PATH, current, { actor: a.key === "all" ? undefined : a.key, page: 1 })}
              className={cn(
                "rounded-full border px-3 py-1 text-xs",
                actor === a.key ? "border-primary bg-primary-soft font-medium text-primary" : "border-border bg-surface text-muted hover:text-foreground",
              )}
            >
              {a.label}
            </Link>
          ))}
        </div>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border bg-background text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">When</th>
              <th className="px-4 py-2 font-medium">Who</th>
              <th className="px-4 py-2 font-medium">What</th>
              <th className="px-4 py-2 font-medium">On</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(({ a, actorName, projectName }) => (
              <tr key={a.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-3 text-muted">{a.createdAt.toLocaleString()}</td>
                <td className="px-4 py-3">
                  {a.actorType === "user" ? actorName ?? "—" : <Badge>{a.actorType === "system" ? "System" : "AI agent"}</Badge>}
                </td>
                <td className="px-4 py-3">
                  <div>{describeAudit(a.action, a.after, a.meta)}</div>
                  <div className="font-mono text-xs text-muted">{a.action}</div>
                </td>
                <td className="px-4 py-3">
                  {a.entityType === "project" && projectName ? (
                    <Link className="text-primary hover:underline" href={`/admin/projects/${a.entityId}`}>
                      {projectName}
                    </Link>
                  ) : (
                    <span className="text-muted">{a.entityType}</span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted">
                  Nothing matches.{" "}
                  <Link href={PATH} className="text-primary hover:underline">
                    Clear filters
                  </Link>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={page} size={size} total={total} href={(n) => withParams(PATH, current, { page: n })} />
    </>
  );
}
