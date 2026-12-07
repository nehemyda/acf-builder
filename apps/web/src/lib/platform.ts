import "server-only";
import { notFound } from "next/navigation";
import { withDbContext } from "@acfb/db";
import { requireStaff, type CurrentUser } from "./session";

/**
 * Platform (super_admin) read-only view of one agency. The web app runs under RLS scoped to the
 * signed-in user's agency; a super_admin looking at another agency runs those reads with that
 * agency as the RLS context. Only for super_admin, and only for reads — pages under
 * /admin/platform never write.
 */
export async function platformScope(orgId: string): Promise<{ u: CurrentUser; read: <T>(fn: () => PromiseLike<T> | T) => Promise<T> }> {
  const u = await requireStaff();
  if (u.role !== "super_admin" || !/^[0-9a-f-]{36}$/i.test(orgId)) notFound();
  return { u, read: (fn) => withDbContext({ orgId, userId: u.id }, fn) };
}
