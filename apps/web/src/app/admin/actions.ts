"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { approvals, clients, db, formSubmissions, projects, writeAudit, type FieldReviewNote, eq } from "@acfb/db";
import { checkTransition, PROJECT_STATUSES, type ProjectStatus } from "@acfb/shared";
import { getDraft, getLatestSubmission } from "@/lib/forms";
import { getAccessibleProject, requireAdmin, requireStaff } from "@/lib/session";
import { startProjectWorkflow, transitionProject } from "@/lib/temporal";
import { createUserWithPassword, generateTempPassword } from "@/lib/users";
import { clientPath } from "@/lib/ids";

type Result = { ok: true } | { ok: false; error: string };

const transitionInput = z.object({
  projectId: z.string().uuid(),
  to: z.enum(PROJECT_STATUSES),
  reason: z.string().trim().max(2000).optional(),
});

/** Generic staff transition (start review, hold, cancel…). Roles are checked by the workflow. */
export async function staffTransition(input: { projectId: string; to: ProjectStatus; reason?: string }): Promise<Result> {
  const u = await requireStaff();
  const { projectId, to, reason } = transitionInput.parse(input);
  const p = await getAccessibleProject(u, projectId);
  if (!p) return { ok: false, error: "Project not found" };
  try {
    await transitionProject(projectId, { to, actorType: "user", actorId: u.id, actorRole: u.role, reason });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin");
  revalidatePath("/admin/pipeline");
  return { ok: true };
}

const reviewInput = z.object({
  projectId: z.string().uuid(),
  decision: z.enum(["approved", "changes_requested", "rejected"]),
  summary: z.string().trim().max(2000).optional(),
  flags: z.array(z.object({ fieldId: z.string(), label: z.string(), note: z.string().trim().max(1000) })).max(100).default([]),
});

/** Admin decision on a CC form: records an approval row, then moves the workflow. */
export async function reviewForm(input: z.input<typeof reviewInput>): Promise<Result> {
  const u = await requireAdmin();
  const { projectId, decision, summary, flags } = reviewInput.parse(input);
  const p = await getAccessibleProject(u, projectId);
  if (!p) return { ok: false, error: "Project not found" };

  const notes: FieldReviewNote[] = flags.map((f) => ({ ...f, note: f.note || "Please review this item." }));
  const reason =
    decision === "changes_requested"
      ? [summary, ...notes.map((n) => `${n.label}: ${n.note}`)].filter(Boolean).join("\n")
      : summary;

  const err = checkTransition(p.status, { to: decision, actorType: "user", actorId: u.id, actorRole: u.role, reason });
  if (err) return { ok: false, error: err };
  if (decision === "changes_requested" && notes.length === 0 && !summary) {
    return { ok: false, error: "Flag at least one field or write a note for the client." };
  }

  const sub = await getLatestSubmission(projectId);
  const h = await headers();
  await db.insert(approvals).values({
    projectId,
    kind: "cc_form",
    targetId: sub?.id ?? null,
    decision,
    byUserId: u.id,
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1",
    userAgent: h.get("user-agent"),
    note: reason ?? null,
  });

  if (decision === "changes_requested") {
    const draft = await getDraft(projectId);
    if (draft) await db.update(formSubmissions).set({ reviewNotes: notes }).where(eq(formSubmissions.id, draft.id));
  }

  try {
    await transitionProject(projectId, {
      to: decision,
      actorType: "user",
      actorId: u.id,
      actorRole: u.role,
      reason: reason || undefined,
      meta: { submissionVersion: sub?.version ?? null, flaggedFields: notes.length },
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin");
  revalidatePath("/admin/pipeline");
  return { ok: true };
}

const clientInput = z.object({
  businessName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().max(40).optional(),
  /** The partner's own reference for this business (optional). */
  customerId: z.string().trim().max(80).optional(),
});

/**
 * Creates a client with its one website (order) and a client login with a temporary password
 * (shown once to the Admin). The AG-ID and order ID are made automatically; the client fills in
 * the CC form next. A second website for the same business is a new client + order.
 */
export async function createClientAccount(
  _prev: unknown,
  formData: FormData,
): Promise<{ ok: true; email: string; password: string; agId: string; orderId: string; href: string } | { ok: false; error: string }> {
  const u = await requireAdmin();
  const parsed = clientInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ") };
  const { businessName, contactName, email, phone } = parsed.data;
  const customerId = parsed.data.customerId || null;
  if (customerId) {
    const dup = await db.query.clients.findFirst({ columns: { id: true }, where: (c, { and: a, eq: e }) => a(e(c.organizationId, u.organizationId), e(c.customerId, customerId)) });
    if (dup) return { ok: false, error: `Customer ID ${customerId} is already used by another client.` };
  }
  const existing = await db.query.user.findFirst({ columns: { id: true }, where: (t, { eq: e }) => e(t.email, email.toLowerCase()) });
  if (existing) return { ok: false, error: "This email already has a login. Use another email for a separate order." };

  const [c] = await db
    .insert(clients)
    .values({ organizationId: u.organizationId, businessName, contactName, contactEmail: email, contactPhone: phone || null, customerId })
    .returning();
  if (!c) return { ok: false, error: "Could not create client" };

  const password = generateTempPassword();
  let orderId = "";
  try {
    const userId = await createUserWithPassword(db, {
      name: contactName,
      email,
      password,
      organizationId: u.organizationId,
      role: "client",
      clientId: c.id,
    });
    const [p] = await db.insert(projects).values({ organizationId: u.organizationId, clientId: c.id, name: businessName, status: "draft" }).returning();
    if (!p) throw new Error("Could not create the website");
    orderId = p.orderId;
    await db.insert(formSubmissions).values({
      projectId: p.id,
      version: 0,
      templateVersion: "base@1",
      data: { "business.name": businessName, "business.email": email, ...(phone ? { "business.phone": phone } : {}) },
      isDraft: true,
    });
    await writeAudit(db, {
      organizationId: u.organizationId,
      actorType: "user",
      actorId: u.id,
      action: "client.created",
      entityType: "client",
      entityId: c.id,
      after: { businessName, contactEmail: email, userId, agId: c.agId, customerId, orderId },
    });
    await writeAudit(db, {
      organizationId: u.organizationId,
      actorType: "user",
      actorId: u.id,
      action: "project.created",
      entityType: "project",
      entityId: p.id,
      after: { name: businessName, orderId, clientId: c.id },
    });
    await startProjectWorkflow(p.id);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  revalidatePath("/admin/partners", "layout");
  return { ok: true, email, password, agId: c.agId, orderId, href: clientPath(u.organizationPid, c.agId) };
}
