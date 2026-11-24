import nodemailer from "nodemailer";
import { db, memberships, notifications, projects, user, writeAudit, and, eq, inArray } from "@acfb/db";
import { findTransition, STATUS_LABELS, type ProjectStatus, type Role, type TransitionRequest } from "@acfb/shared";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
});

export async function loadProject(projectId: string): Promise<{ status: ProjectStatus; previousStatus: ProjectStatus | null }> {
  const p = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!p) throw new Error(`Project ${projectId} not found`);
  return { status: p.status, previousStatus: p.previousStatus };
}

/**
 * Writes the new status + audit row atomically, then notifies.
 * Idempotent: a retry after a successful write is a no-op.
 */
export async function applyTransition(input: { projectId: string; from: ProjectStatus; req: TransitionRequest }) {
  const { projectId, from, req } = input;
  const rule = findTransition(from, req.to);
  const label = rule?.label ?? (from === "on_hold" ? "Resume project" : `${from} → ${req.to}`);

  const project = await db.transaction(async (tx) => {
    const updated = await tx
      .update(projects)
      .set({
        status: req.to,
        previousStatus: req.to === "on_hold" ? from : from === "on_hold" ? null : undefined,
      })
      .where(and(eq(projects.id, projectId), eq(projects.status, from)))
      .returning();
    const p = updated[0];
    if (!p) return null; // already applied by an earlier attempt
    await writeAudit(tx, {
      organizationId: p.organizationId,
      actorType: req.actorType,
      actorId: req.actorId,
      action: "project.status_changed",
      entityType: "project",
      entityId: projectId,
      before: { status: from },
      after: { status: req.to },
      meta: { label, reason: req.reason ?? null, actorRole: req.actorRole, ...(req.meta ?? {}) },
    });
    return p;
  });

  if (project) await notifyForTransition(project, from, req, label);
}

type ProjectRow = typeof projects.$inferSelect;

async function notifyForTransition(p: ProjectRow, from: ProjectStatus, req: TransitionRequest, label: string) {
  const staffRoles: Role[] = ["super_admin", "admin"];
  const toStaff: ProjectStatus[] = ["submitted"];
  const toClient: ProjectStatus[] = ["changes_requested", "rejected", "approved"];

  let audience: "staff" | "client" | null = null;
  if (toStaff.includes(req.to)) audience = "staff";
  if (toClient.includes(req.to)) audience = "client";
  if (!audience) return;

  const recipients = await db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(
      audience === "staff"
        ? and(eq(memberships.organizationId, p.organizationId), inArray(memberships.role, staffRoles))
        : and(eq(memberships.organizationId, p.organizationId), eq(memberships.clientId, p.clientId)),
    );
  if (recipients.length === 0) return;

  const link = `${APP_URL}${audience === "staff" ? "/admin" : "/portal"}/projects/${p.id}`;
  const title =
    req.to === "submitted"
      ? `CC form ${from === "changes_requested" ? "resubmitted" : "submitted"}: ${p.name}`
      : req.to === "changes_requested"
        ? `Changes requested on your website form`
        : req.to === "rejected"
          ? `Update on your website project`
          : `Your website content was approved 🎉`;
  const body =
    req.to === "approved"
      ? `Great news — "${p.name}" was approved. Next, we'll design your site.`
      : req.to === "changes_requested"
        ? `Please update a few items on "${p.name}".${req.reason ? `\n\nNote from our team: ${req.reason}` : ""}`
        : req.to === "rejected"
          ? `"${p.name}" could not proceed.${req.reason ? `\n\nReason: ${req.reason}` : ""}`
          : `"${p.name}" is ready for review (${STATUS_LABELS[req.to]}).`;

  await db.insert(notifications).values(
    recipients.map((r) => ({ userId: r.id, type: `project.${req.to}`, title, body, link })),
  );

  for (const r of recipients) {
    try {
      await mailer.sendMail({
        from: process.env.MAIL_FROM ?? "ACF Builder <no-reply@acfb.localhost>",
        to: `${r.name} <${r.email}>`,
        subject: title,
        text: `${body}\n\nOpen: ${link}\n\n— ACF Builder (${label})`,
      });
    } catch (e) {
      // Email is best-effort; the in-app notification is already stored.
      console.warn("email failed", (e as Error).message);
    }
  }
}
