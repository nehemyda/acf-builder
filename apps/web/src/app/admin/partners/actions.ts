"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clients, db, organizations, withDbContext, writeAudit, and, eq } from "@acfb/db";
import { clientPath, partnerPath } from "@/lib/ids";
import { requireAdmin, requireStaff } from "@/lib/session";

const pgCode = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;

/* ---------- Partner ID (super admin) ---------- */

export type PidResult = { ok: true; pid: string; href: string } | { ok: false; error: string } | null;

const pidInput = z.object({
  orgId: z.string().uuid(),
  pid: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,8}$/, "Use 2–8 letters or digits, e.g. PRBS."),
});

/** Super admin sets a partner's PID. Unique across the platform; audited. URLs follow it. */
export async function setPartnerPid(_prev: PidResult, form: FormData): Promise<PidResult> {
  const u = await requireStaff();
  if (u.role !== "super_admin") return { ok: false, error: "Only a super admin can change a PID." };
  const parsed = pidInput.safeParse({ orgId: form.get("orgId"), pid: form.get("pid") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid PID" };
  const { orgId, pid } = parsed.data;
  try {
    // Runs with the partner as the RLS context (an agency may only write its own row); audited there.
    return await withDbContext({ orgId, userId: u.id }, async () => {
      const [org] = await db.select({ pid: organizations.pid }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
      if (!org) return { ok: false as const, error: "Partner not found." };
      if (org.pid !== pid) {
        await db.update(organizations).set({ pid, updatedAt: new Date() }).where(eq(organizations.id, orgId));
        await writeAudit(db, {
          organizationId: orgId,
          actorType: "user",
          actorId: u.id,
          action: "partner.pid_changed",
          entityType: "organization",
          entityId: orgId,
          before: { pid: org.pid },
          after: { pid },
        });
      }
      return { ok: true as const, pid, href: partnerPath(pid) };
    });
  } catch (e) {
    if (pgCode(e) === "23505") return { ok: false, error: `${pid} is already used by another partner.` };
    throw e;
  }
}

/* ---------- Customer ID (Admin, own clients) ---------- */

export type CustomerIdResult = { ok: true; customerId: string | null } | { ok: false; error: string } | null;

const customerInput = z.object({ clientId: z.string().uuid(), customerId: z.string().trim().max(80) });

/** The partner's own reference for a client (their CRM / billing). Optional; unique within the partner. */
export async function setCustomerId(_prev: CustomerIdResult, form: FormData): Promise<CustomerIdResult> {
  const u = await requireAdmin();
  const parsed = customerInput.safeParse({ clientId: form.get("clientId"), customerId: form.get("customerId") ?? "" });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid customer ID" };
  const { clientId } = parsed.data;
  const customerId = parsed.data.customerId || null;
  const [c] = await db
    .select({ customerId: clients.customerId, agId: clients.agId })
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.organizationId, u.organizationId)))
    .limit(1);
  if (!c) return { ok: false, error: "Client not found." };
  if (c.customerId === customerId) return { ok: true, customerId };
  try {
    await db.update(clients).set({ customerId, updatedAt: new Date() }).where(eq(clients.id, clientId));
  } catch (e) {
    if (pgCode(e) === "23505") return { ok: false, error: `Customer ID ${customerId} is already used by another client.` };
    throw e;
  }
  await writeAudit(db, {
    organizationId: u.organizationId,
    actorType: "user",
    actorId: u.id,
    action: "client.customer_id_changed",
    entityType: "client",
    entityId: clientId,
    before: { customerId: c.customerId },
    after: { customerId },
  });
  revalidatePath(clientPath(u.organizationPid, c.agId));
  return { ok: true, customerId };
}
