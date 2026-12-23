"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clients, db, eq, formSubmissions, projects, sql, user, withDbContext, writeAudit } from "@acfb/db";
import { clientPath } from "@/lib/ids";
import { buildFormTemplate, canSubmit, computeCompleteness, INDUSTRIES, type Answers } from "@acfb/industries";
import { auth } from "@/lib/auth";
import { getDraft } from "@/lib/forms";
import { allowStart, clearGrantCookie, clientIp, guestProject, intakeOrg, readIntakeSettings, setGrantCookie, signGrant } from "@/lib/intake";
import { sendEmail, startProjectWorkflow, transitionProject } from "@/lib/temporal";
import { createUserWithPassword } from "@/lib/users";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

const startInput = z.object({
  businessName: z.string().trim().min(2, "Business name is too short").max(80),
  contactName: z.string().trim().min(2, "Your name is too short").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: z.string().trim().max(40).optional(),
  /** Honeypot: hidden from people, bots fill it. */
  website: z.string().optional(),
});

export type StartState = { error?: string; existing?: boolean } | undefined;

/** Step 0 of the public form: who you are. Creates the client + draft project, no account yet. */
export async function startIntake(orgSlug: string, _prev: StartState, formData: FormData): Promise<StartState> {
  const org = await intakeOrg(orgSlug);
  if (!org) return { error: "This form is not available." };
  const parsed = startInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { businessName, contactName, email, phone, website } = parsed.data;
  if (website) redirect(`/start/${org.pid}`); // bot: pretend it worked
  if (!(await allowStart())) return { error: "Too many forms started from this network. Please try again in an hour." };

  const existing = await db.query.user.findFirst({ columns: { id: true }, where: eq(user.email, email) });
  if (existing) return { existing: true, error: "This email already has an account. For another website, use a different email or contact us — each website is a separate order." };

  const ip = await clientIp();
  const projectId = await withDbContext({ orgId: org.id }, async () => {
    const [c] = await db.insert(clients).values({ organizationId: org.id, businessName, contactName, contactEmail: email, contactPhone: phone || null, source: "cc_form" }).returning();
    const [p] = await db.insert(projects).values({ organizationId: org.id, clientId: c!.id, name: businessName, status: "draft" }).returning();
    await db.insert(formSubmissions).values({
      projectId: p!.id,
      version: 0,
      templateVersion: "base@1",
      data: { "business.name": businessName, "business.email": email, ...(phone ? { "business.phone": phone } : {}) },
      isDraft: true,
    });
    await writeAudit(db, {
      organizationId: org.id,
      actorType: "system",
      actorId: null,
      action: "project.created",
      entityType: "project",
      entityId: p!.id,
      after: { name: businessName },
      meta: { source: "public_form", contactName, contactEmail: email, ip },
    });
    // New lead: tell the partner's team (optional, Partner settings → Public CC form).
    const s = await db.query.organizations.findFirst({ columns: { settings: true }, where: (o, { eq: e }) => e(o.id, org.id) });
    if (readIntakeSettings(s?.settings).notifyOnStart) {
      await db.execute(
        sql`select acfb_notify_staff('lead.started', ${`New lead: ${businessName}`}, ${`${contactName} started the CC form (order ${p!.orderId}).`}, ${clientPath(org.pid, c!.agId)})`,
      );
    }
    return p!.id;
  });
  await startProjectWorkflow(projectId);

  const grant = signGrant({ projectId, orgId: org.id });
  await setGrantCookie(grant);
  await sendEmail({
    to: email,
    subject: `Continue your website form — ${org.name}`,
    text: `Hi ${contactName},\n\nThanks for starting your website with ${org.name}. Your answers save automatically.\nTo continue later (on any device), open:\n\n${APP_URL}/start/${org.pid}/continue?g=${encodeURIComponent(grant)}\n\nThe link works for 30 days. Keep it private: anyone with it can edit your form.`,
  }).catch(() => undefined);
  redirect(`/start/${org.pid}`);
}

const answersSchema = z.record(z.string(), z.unknown());

/** Guest autosave (same rules as the portal's saveDraft). */
export async function guestSaveDraft(projectId: string, answers: Answers): Promise<{ ok: true; completeness: number } | { ok: false; error: string }> {
  const p = await guestProject(projectId);
  if (!p) return { ok: false, error: "This form link has expired. Open the link from your email to continue." };
  const data = answersSchema.parse(answers) as Answers;
  const industry = typeof data["business.industry"] === "string" ? (data["business.industry"] as string) : null;
  const template = buildFormTemplate(industry);
  const { score } = computeCompleteness(template, data);
  return withDbContext({ orgId: p.organizationId }, async () => {
    const draft = await getDraft(projectId);
    if (!draft) return { ok: false as const, error: "Draft missing" };
    await db.update(formSubmissions).set({ data, completeness: score, templateVersion: template.version }).where(eq(formSubmissions.id, draft.id));
    if (industry !== p.industry) await db.update(projects).set({ industry }).where(eq(projects.id, projectId));
    return { ok: true as const, completeness: score };
  });
}

/**
 * Guest submit: freeze the answers, create the client's account (they set a password from the
 * email we send), submit, then apply the agency's intake rule (manual review or auto-start).
 */
export async function guestSubmit(projectId: string): Promise<{ ok: false; error: string } | { ok: true; next: string }> {
  const p = await guestProject(projectId);
  if (!p) return { ok: false, error: "This form link has expired. Open the link from your email to continue." };
  const orgId = p.organizationId;

  const prep = await withDbContext({ orgId }, async () => {
    const draft = await getDraft(projectId);
    const c = p.clientId ? await db.query.clients.findFirst({ where: eq(clients.id, p.clientId) }) : undefined;
    const org = await db.query.organizations.findFirst({ where: (o, { eq: e }) => e(o.id, orgId) });
    return { draft, c, org };
  });
  const { draft, c, org } = prep;
  if (!draft || !c?.contactEmail || !org) return { ok: false, error: "Draft missing" };
  const data = draft.data as Answers;
  const industry = data["business.industry"];
  if (typeof industry !== "string" || !industry) return { ok: false, error: "Choose your industry first." };
  const template = buildFormTemplate(industry);
  const result = computeCompleteness(template, data);
  if (!canSubmit(result)) return { ok: false, error: `Please fill in: ${result.missingRequired.map((m) => m.label).join(", ")}.` };

  // The account is created now, on submit. A random password nobody knows; the client sets their own.
  let userId: string;
  try {
    userId = await withDbContext({ orgId }, () =>
      createUserWithPassword(db, {
        name: c.contactName ?? c.businessName,
        email: c.contactEmail!,
        password: randomBytes(24).toString("base64url"),
        organizationId: orgId,
        role: "client",
        clientId: c.id,
      }),
    );
  } catch {
    return { ok: false, error: "This email already has an account. Log in to submit from your portal." };
  }

  await withDbContext({ orgId }, async () => {
    await db.insert(formSubmissions).values({
      projectId,
      version: 1,
      templateVersion: template.version,
      data,
      completeness: result.score,
      isDraft: false,
      submittedBy: userId,
      submittedAt: new Date(),
    });
    await writeAudit(db, {
      organizationId: orgId,
      actorType: "user",
      actorId: userId,
      action: "client.account_created",
      entityType: "client",
      entityId: c.id,
      after: { userId, email: c.contactEmail },
      meta: { source: "public_form" },
    });
  });

  try {
    await transitionProject(projectId, { to: "submitted", actorType: "user", actorId: userId, actorRole: "client", meta: { submissionVersion: 1, completeness: result.score, source: "public_form" } });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  // Intake rule. (Later: a payment step goes here — "submitted → awaiting payment" — before any build.)
  const rule = readIntakeSettings(org.settings);
  const supported = industry in INDUSTRIES;
  if (rule.mode === "auto" && supported && result.score >= rule.minCompleteness) {
    const meta = { auto: true, rule: `auto-start: form ≥ ${rule.minCompleteness}% complete (${result.score}%)` };
    try {
      await transitionProject(projectId, { to: "in_review", actorType: "system", actorId: null, actorRole: null, meta });
      await transitionProject(projectId, { to: "approved", actorType: "system", actorId: null, actorRole: null, meta });
    } catch {
      // Stays submitted for a person to review.
    }
  }

  // Email: set your password (Better Auth reset flow; the link lands on /reset-password).
  await auth.api.requestPasswordReset({ body: { email: c.contactEmail, redirectTo: `${APP_URL}/reset-password?welcome=1` } }).catch(() => undefined);
  await clearGrantCookie();
  return { ok: true, next: `/start/${org.pid}/done` };
}
