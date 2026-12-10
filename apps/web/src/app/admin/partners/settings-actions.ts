"use server";

import { revalidatePath } from "next/cache";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { account, clients, db, memberships, organizations, session, user, withDbContext, writeAudit, and, eq } from "@acfb/db";
import { brandSchema, readBrand } from "@/lib/brand";
import { clientPath, partnerPath } from "@/lib/ids";
import { requireAdmin, requireStaff } from "@/lib/session";
import { createUserWithPassword, generateTempPassword } from "@/lib/users";

export type FormResult = { ok: true; message?: string; email?: string; password?: string } | { ok: false; error: string } | null;

const pgCode = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input";
const str = (form: FormData, k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");

/* ---------------- Partner profile & white-label brand ---------------- */

const profileInput = z.object({ orgId: z.string().uuid(), name: z.string().trim().min(2, "Partner name is too short.").max(120) });

/**
 * Partner name + white-label brand. An Admin edits their own partner; a super admin any partner
 * (written with that partner as the RLS context). Audited as partner.updated.
 */
export async function savePartnerProfile(_prev: FormResult, form: FormData): Promise<FormResult> {
  const u = await requireStaff();
  const p = profileInput.safeParse({ orgId: str(form, "orgId"), name: str(form, "name") });
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const b = brandSchema.safeParse({
    name: str(form, "brandName"),
    color: str(form, "brandColor"),
    supportEmail: str(form, "supportEmail"),
    supportPhone: str(form, "supportPhone"),
    website: str(form, "website"),
  });
  if (!b.success) return { ok: false, error: firstIssue(b.error) };
  const { orgId, name } = p.data;
  const own = orgId === u.organizationId;
  if (!(u.role === "super_admin" || (own && u.role === "admin"))) return { ok: false, error: "Only an Admin can change partner settings." };

  return withDbContext({ orgId, userId: u.id }, async () => {
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, orgId) });
    if (!org) return { ok: false as const, error: "Partner not found." };
    const before = { name: org.name, brand: readBrand(org.settings) };
    const after = { name, brand: b.data };
    if (JSON.stringify(before) === JSON.stringify(after)) return { ok: true as const, message: "No changes." };
    await db
      .update(organizations)
      .set({ name, settings: { ...org.settings, brand: b.data }, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    await writeAudit(db, { organizationId: orgId, actorType: "user", actorId: u.id, action: "partner.updated", entityType: "organization", entityId: orgId, before, after });
    revalidatePath(partnerPath(org.pid), "layout");
    revalidatePath("/admin/partners");
    return { ok: true as const, message: "Saved." };
  });
}

/* ---------------- Logins: team members and client portal logins ---------------- */

const STAFF_ROLES_EDITABLE = ["admin", "designer"] as const;

const teamInput = z.object({
  name: z.string().trim().min(2, "Name is too short.").max(120),
  email: z.string().trim().email("Enter a valid email."),
  role: z.enum(STAFF_ROLES_EDITABLE),
});

/** Adds a team member (Admin or Designer) to the Admin's own partner, with a temporary password shown once. */
export async function addTeamMember(_prev: FormResult, form: FormData): Promise<FormResult> {
  const u = await requireAdmin();
  const p = teamInput.safeParse({ name: str(form, "name"), email: str(form, "email"), role: str(form, "role") });
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const exists = await db.query.user.findFirst({ columns: { id: true }, where: eq(user.email, p.data.email.toLowerCase()) });
  if (exists) return { ok: false, error: "This email already has a login." };
  const password = generateTempPassword();
  const userId = await createUserWithPassword(db, { ...p.data, password, organizationId: u.organizationId });
  await writeAudit(db, {
    organizationId: u.organizationId,
    actorType: "user",
    actorId: u.id,
    action: "team.member_added",
    entityType: "user",
    entityId: userId,
    after: { name: p.data.name, email: p.data.email, role: p.data.role },
  });
  revalidatePath(partnerPath(u.organizationPid), "layout");
  return { ok: true, email: p.data.email.toLowerCase(), password };
}

/** A membership the Admin may manage: in their partner, not themself, not a super admin. */
async function manageable(adminId: string, orgId: string, membershipId: string) {
  const [m] = await db
    .select({ id: memberships.id, userId: memberships.userId, role: memberships.role, clientId: memberships.clientId, email: user.email, name: user.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.id, membershipId), eq(memberships.organizationId, orgId)))
    .limit(1);
  if (!m) return { error: "Login not found." } as const;
  if (m.userId === adminId) return { error: "You can't change your own login here." } as const;
  if (m.role === "super_admin") return { error: "A super admin can't be changed here." } as const;
  return { m } as const;
}

async function revalidateFor(pid: string, clientId: string | null) {
  if (!clientId) return revalidatePath(partnerPath(pid), "layout");
  const c = await db.query.clients.findFirst({ columns: { agId: true }, where: eq(clients.id, clientId) });
  if (c) revalidatePath(clientPath(pid, c.agId), "layout");
}

const roleInput = z.object({ membershipId: z.string().uuid(), role: z.enum(STAFF_ROLES_EDITABLE) });

/** Changes a team member between Admin and Designer. */
export async function setTeamRole(input: z.input<typeof roleInput>): Promise<FormResult> {
  const u = await requireAdmin();
  const p = roleInput.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const r = await manageable(u.id, u.organizationId, p.data.membershipId);
  if ("error" in r) return { ok: false, error: r.error! };
  if (r.m.role === "client") return { ok: false, error: "Client logins have no team role." };
  if (r.m.role === p.data.role) return { ok: true };
  await db.update(memberships).set({ role: p.data.role, updatedAt: new Date() }).where(eq(memberships.id, r.m.id));
  await writeAudit(db, {
    organizationId: u.organizationId,
    actorType: "user",
    actorId: u.id,
    action: "team.role_changed",
    entityType: "user",
    entityId: r.m.userId,
    before: { role: r.m.role },
    after: { role: p.data.role, email: r.m.email },
  });
  await revalidateFor(u.organizationPid, null);
  return { ok: true };
}

const membershipInput = z.object({ membershipId: z.string().uuid() });

/** New temporary password for a team member or a client login (shown once); signs them out everywhere. */
export async function resetLoginPassword(input: z.input<typeof membershipInput>): Promise<FormResult> {
  const u = await requireAdmin();
  const p = membershipInput.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const r = await manageable(u.id, u.organizationId, p.data.membershipId);
  if ("error" in r) return { ok: false, error: r.error! };
  const password = generateTempPassword();
  const hash = await hashPassword(password);
  const updated = await db
    .update(account)
    .set({ password: hash, updatedAt: new Date() })
    .where(and(eq(account.userId, r.m.userId), eq(account.providerId, "credential")))
    .returning({ id: account.id });
  if (updated.length === 0) return { ok: false, error: "This login has no password to reset." };
  await db.delete(session).where(eq(session.userId, r.m.userId));
  await writeAudit(db, {
    organizationId: u.organizationId,
    actorType: "user",
    actorId: u.id,
    action: r.m.clientId ? "client.login_password_reset" : "team.password_reset",
    entityType: r.m.clientId ? "client" : "user",
    entityId: r.m.clientId ?? r.m.userId,
    after: { email: r.m.email },
  });
  return { ok: true, email: r.m.email, password };
}

/** Removes a team member or client login from this partner and signs them out. The user record stays (audit history). */
export async function removeLogin(input: z.input<typeof membershipInput>): Promise<FormResult> {
  const u = await requireAdmin();
  const p = membershipInput.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const r = await manageable(u.id, u.organizationId, p.data.membershipId);
  if ("error" in r) return { ok: false, error: r.error! };
  await db.delete(memberships).where(eq(memberships.id, r.m.id));
  await db.delete(session).where(eq(session.userId, r.m.userId));
  await writeAudit(db, {
    organizationId: u.organizationId,
    actorType: "user",
    actorId: u.id,
    action: r.m.clientId ? "client.login_removed" : "team.member_removed",
    entityType: r.m.clientId ? "client" : "user",
    entityId: r.m.clientId ?? r.m.userId,
    before: { email: r.m.email, name: r.m.name, role: r.m.role },
    after: { email: r.m.email, removed: true },
  });
  await revalidateFor(u.organizationPid, r.m.clientId);
  return { ok: true };
}

/* ---------------- Client details ---------------- */

const optText = (max: number) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable());

const clientInput = z.object({
  clientId: z.string().uuid(),
  businessName: z.string().trim().min(2, "Business name is too short.").max(120),
  contactName: optText(120),
  contactEmail: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().email("Contact email is not valid.").nullable()),
  contactPhone: optText(40),
  customerId: optText(80),
});

/** Business name, contact and Customer ID of a client. Audited as client.updated (changed fields only). */
export async function saveClientDetails(_prev: FormResult, form: FormData): Promise<FormResult> {
  const u = await requireAdmin();
  const p = clientInput.safeParse({
    clientId: str(form, "clientId"),
    businessName: str(form, "businessName"),
    contactName: str(form, "contactName"),
    contactEmail: str(form, "contactEmail"),
    contactPhone: str(form, "contactPhone"),
    customerId: str(form, "customerId"),
  });
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const { clientId, ...next } = p.data;
  const c = await db.query.clients.findFirst({ where: and(eq(clients.id, clientId), eq(clients.organizationId, u.organizationId)) });
  if (!c) return { ok: false, error: "Client not found." };
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const k of Object.keys(next) as (keyof typeof next)[]) {
    if ((c[k] ?? null) !== next[k]) {
      before[k] = c[k] ?? null;
      after[k] = next[k];
    }
  }
  if (Object.keys(after).length === 0) return { ok: true, message: "No changes." };
  try {
    await db.update(clients).set({ ...next, updatedAt: new Date() }).where(eq(clients.id, clientId));
  } catch (e) {
    if (pgCode(e) === "23505") return { ok: false, error: `Customer ID ${next.customerId} is already used by another client.` };
    throw e;
  }
  await writeAudit(db, { organizationId: u.organizationId, actorType: "user", actorId: u.id, action: "client.updated", entityType: "client", entityId: clientId, before, after });
  revalidatePath(clientPath(u.organizationPid, c.agId), "layout");
  revalidatePath(partnerPath(u.organizationPid));
  return { ok: true, message: "Saved." };
}

const loginInput = z.object({ clientId: z.string().uuid(), name: z.string().trim().min(2, "Name is too short.").max(120), email: z.string().trim().email("Enter a valid email.") });

/** Adds another portal login for a client, with a temporary password shown once. */
export async function addPortalLogin(_prev: FormResult, form: FormData): Promise<FormResult> {
  const u = await requireAdmin();
  const p = loginInput.safeParse({ clientId: str(form, "clientId"), name: str(form, "name"), email: str(form, "email") });
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const c = await db.query.clients.findFirst({ where: and(eq(clients.id, p.data.clientId), eq(clients.organizationId, u.organizationId)) });
  if (!c) return { ok: false, error: "Client not found." };
  const exists = await db.query.user.findFirst({ columns: { id: true }, where: eq(user.email, p.data.email.toLowerCase()) });
  if (exists) return { ok: false, error: "This email already has a login." };
  const password = generateTempPassword();
  const userId = await createUserWithPassword(db, { name: p.data.name, email: p.data.email, password, organizationId: u.organizationId, role: "client", clientId: c.id });
  await writeAudit(db, {
    organizationId: u.organizationId,
    actorType: "user",
    actorId: u.id,
    action: "client.login_added",
    entityType: "client",
    entityId: c.id,
    after: { userId, name: p.data.name, email: p.data.email.toLowerCase() },
  });
  revalidatePath(clientPath(u.organizationPid, c.agId), "layout");
  return { ok: true, email: p.data.email.toLowerCase(), password };
}
