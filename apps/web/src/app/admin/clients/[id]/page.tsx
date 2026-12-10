import { notFound, redirect } from "next/navigation";
import { clients, db, and, eq } from "@acfb/db";
import { clientPath } from "@/lib/ids";
import { requireStaff } from "@/lib/session";

/** Old address (/admin/clients/{internal id}) → /admin/partners/{PID}/{AG-ID}. */
export default async function OldClient({ params }: PageProps<"/admin/clients/[id]">) {
  const u = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [c] = await db
    .select({ agId: clients.agId })
    .from(clients)
    .where(and(eq(clients.id, id), eq(clients.organizationId, u.organizationId)))
    .limit(1);
  if (!c) notFound();
  redirect(clientPath(u.organizationPid, c.agId));
}
