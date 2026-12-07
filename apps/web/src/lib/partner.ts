import "server-only";
import { notFound, redirect } from "next/navigation";
import { db, sql, withDbContext } from "@acfb/db";
import { isPid, partnerPath } from "./ids";
import { requireStaff, type CurrentUser } from "./session";

export interface PartnerScope {
  u: CurrentUser;
  org: { id: string; name: string; pid: string; createdAt: Date };
  /** The signed-in user's own agency (full access) — otherwise a super admin's read-only view. */
  own: boolean;
  /** Runs reads with this partner as the Row Level Security context. */
  read: <T>(fn: () => PromiseLike<T> | T) => Promise<T>;
}

/**
 * Resolves /admin/partners/{PID}. Staff see only their own partner; a super admin may open any
 * partner read-only (reads run with that partner as the RLS context; pages never write there).
 * A lowercase PID redirects to the canonical one; anything else is "not found".
 */
export async function partnerScope(pidParam: string, rest = ""): Promise<PartnerScope> {
  const u = await requireStaff();
  if (!isPid(pidParam)) notFound();
  const pid = pidParam.toUpperCase();
  if (pid !== pidParam) redirect(partnerPath(pid) + rest);

  if (pid === u.organizationPid) {
    return {
      u,
      own: true,
      org: { id: u.organizationId, name: u.organizationName, pid, createdAt: new Date(0) },
      read: (fn) => withDbContext({ orgId: u.organizationId, userId: u.id }, fn),
    };
  }
  if (u.role !== "super_admin") notFound();
  // Other partners are invisible under RLS; the overview function (super_admin only) maps PID → partner.
  const res = await db.execute(sql`select organization_id, name, pid, created_at from acfb_platform_overview(now()) where pid = ${pid}`);
  const row = res.rows[0] as { organization_id: string; name: string; pid: string; created_at: string } | undefined;
  if (!row) notFound();
  return {
    u,
    own: false,
    org: { id: row.organization_id, name: row.name, pid: row.pid, createdAt: new Date(row.created_at) },
    read: (fn) => withDbContext({ orgId: row.organization_id, userId: u.id }, fn),
  };
}
