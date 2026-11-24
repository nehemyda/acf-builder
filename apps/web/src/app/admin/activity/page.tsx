import Link from "next/link";
import { auditLogs, db, projects, user, and, desc, eq, sql } from "@acfb/db";
import { describeAudit } from "@/components/history";
import { Badge, Card, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "Activity" };

export default async function ActivityPage() {
  const u = await requireStaff();
  const rows = await db
    .select({ a: auditLogs, actorName: user.name, projectName: projects.name })
    .from(auditLogs)
    .leftJoin(user, eq(user.id, auditLogs.actorId))
    // entity_id is text (it can point at any entity), so cast the uuid to compare.
    .leftJoin(projects, and(eq(auditLogs.entityType, "project"), sql`${projects.id}::text = ${auditLogs.entityId}`))
    .where(eq(auditLogs.organizationId, u.organizationId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(200);

  return (
    <>
      <PageHeader title="Activity" subtitle="Append-only audit log — every action by people, the system, and (later) the AI agent." />
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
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
          </tbody>
        </table>
      </Card>
    </>
  );
}
