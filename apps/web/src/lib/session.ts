import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, memberships, organizations, projects, and, eq, sql, withDbContext } from "@acfb/db";
import { isAdmin, isStaff, type Role } from "@acfb/shared";
import { auth } from "./auth";
import "./db-context";
import { isAgId, isOrderId } from "./ids"; // registers the Row Level Security context for every query in this request

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  organizationId: string;
  organizationName: string;
  /** Partner ID (PID) of the user's agency, e.g. "PRBS". */
  organizationPid: string;
  clientId: string | null;
}

/** Data Access Layer: the one place that reads the session. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // The session lives in global auth tables: read it with an explicit (empty) RLS context so the
  // per-query resolver (db-context.ts, which calls this function) is never re-entered.
  const h = await headers();
  const s = await withDbContext({}, () => auth.api.getSession({ headers: h }));
  if (!s) return null;
  // Before the agency is known, RLS lets a user read only their own memberships.
  const m = await withDbContext({ userId: s.user.id }, () =>
    db
    .select({
      role: memberships.role,
      organizationId: memberships.organizationId,
      clientId: memberships.clientId,
      organizationName: organizations.name,
      organizationPid: organizations.pid,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, s.user.id))
    .limit(1),
  );
  const mem = m[0];
  if (!mem) return null;
  return { id: s.user.id, name: s.user.name, email: s.user.email, ...mem };
});

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireStaff(): Promise<CurrentUser> {
  const u = await requireUser();
  if (!isStaff(u.role)) redirect("/portal");
  return u;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const u = await requireUser();
  if (!isAdmin(u.role)) throw new Error("Admins only");
  return u;
}

export async function requireClient(): Promise<CurrentUser & { clientId: string }> {
  const u = await requireUser();
  if (u.role !== "client" || !u.clientId) redirect("/admin");
  return u as CurrentUser & { clientId: string };
}

/**
 * Loads a project the user may access: staff → same org; client → own client only.
 * Tenant isolation is enforced here (Postgres RLS is planned, see docs/05).
 */
export async function getAccessibleProject(u: CurrentUser, projectId: string) {
  // By internal id, the client's AG-ID (one website per client; as in URLs) or the order ID.
  const byAg = isAgId(projectId);
  const byOrder = isOrderId(projectId);
  if (!byAg && !byOrder && !/^[0-9a-f-]{36}$/i.test(projectId)) return null;
  const match = byAg
    ? sql`${projects.clientId} = (select c.id from clients c where c.ag_id = ${projectId.toUpperCase()})`
    : byOrder
      ? eq(projects.orderId, projectId.toUpperCase())
      : eq(projects.id, projectId);
  const where =
    u.role === "client"
      ? and(match, eq(projects.organizationId, u.organizationId), eq(projects.clientId, u.clientId ?? ""))
      : and(match, eq(projects.organizationId, u.organizationId));
  return (await db.query.projects.findFirst({ where })) ?? null;
}
