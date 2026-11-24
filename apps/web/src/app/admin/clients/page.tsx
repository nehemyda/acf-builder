import { clients, db, projects, count, desc, eq } from "@acfb/db";
import { isAdmin } from "@acfb/shared";
import { Card, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { timeAgo } from "@/lib/utils";
import { NewClientForm } from "./new-client-form";

export const metadata = { title: "Clients" };

export default async function ClientsPage() {
  const u = await requireStaff();
  const rows = await db
    .select({ c: clients, projectCount: count(projects.id) })
    .from(clients)
    .leftJoin(projects, eq(projects.clientId, clients.id))
    .where(eq(clients.organizationId, u.organizationId))
    .groupBy(clients.id)
    .orderBy(desc(clients.createdAt));

  return (
    <>
      <PageHeader title="Clients" subtitle="Businesses you build websites for. Each gets a login to the client portal." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-background text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Business</th>
                <th className="px-4 py-2 font-medium">Contact</th>
                <th className="px-4 py-2 font-medium">Projects</th>
                <th className="px-4 py-2 font-medium">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ c, projectCount }) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.businessName}</td>
                  <td className="px-4 py-3">
                    <div>{c.contactName}</div>
                    <div className="text-xs text-muted">{c.contactEmail}</div>
                  </td>
                  <td className="px-4 py-3">{projectCount}</td>
                  <td className="px-4 py-3 text-muted">{timeAgo(c.createdAt)}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-muted">
                    No clients yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
        {isAdmin(u.role) && <NewClientForm />}
      </div>
    </>
  );
}
