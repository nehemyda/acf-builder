import nodemailer from "nodemailer";
import { ApplicationFailure } from "@temporalio/activity";
import { clientApprovalRequired } from "@acfb/db/settings";
import { db, memberships, notifications, projects, sql, user, writeAudit, and, eq, inArray } from "@acfb/db";
import { findTransition, type ProjectStatus, type Role, type TransitionRequest } from "@acfb/shared";

export { createDesignVersion, fillDesignPhotos, screenshotDesign, selfReviewDesign } from "./design-activities";
export { triageIncident, dailyDigest } from "./ops/activities";
import { maybeStartOpsTriage } from "./ops/start";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
});

/** One email (public form "continue later", set-password links). Throws so Temporal retries. */
export async function sendEmail(mail: { to: string; subject: string; text: string }): Promise<void> {
  await mailer.sendMail({ from: process.env.MAIL_FROM ?? "ACF Builder <no-reply@acfb.localhost>", to: mail.to, subject: mail.subject, text: mail.text });
}

export async function loadProject(projectId: string): Promise<{ status: ProjectStatus; previousStatus: ProjectStatus | null }> {
  const p = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!p) throw new Error(`Project ${projectId} not found`);
  return { status: p.status, previousStatus: p.previousStatus };
}

/**
 * Writes the new status (+ status-specific fields) and an audit row atomically, then notifies.
 * Idempotent: a retry after a successful write is a no-op.
 */
export async function applyTransition(input: { projectId: string; from: ProjectStatus; req: TransitionRequest }) {
  const { projectId, from, req } = input;
  const rule = findTransition(from, req.to);
  const label = rule?.label ?? (from === "on_hold" ? "Resume project" : `${from} → ${req.to}`);
  const designId = typeof req.meta?.designId === "string" ? req.meta.designId : undefined;

  // "Approve & build" skips client review: allowed only when client approval is OFF for this
  // project, and it must name the design version it locks for the build.
  if (from === "design_internal_review" && req.to === "design_approved") {
    // A clone ("keep my current website design") has no design review: the system approves it.
    const clone = req.actorType === "system" && req.meta?.clone === true;
    const { required } = clone ? { required: false } : await clientApprovalRequired(projectId);
    if (required) throw ApplicationFailure.nonRetryable("This project needs the client's approval. Send the preview to the client, or turn client approval off first.", "InvalidTransition");
    if (!designId) throw ApplicationFailure.nonRetryable("Approve & build needs the design version to lock.", "InvalidTransition");
  }

  let auditId = "";
  const project = await db.transaction(async (tx) => {
    const updated = await tx
      .update(projects)
      .set({
        status: req.to,
        previousStatus: req.to === "on_hold" ? from : from === "on_hold" ? null : undefined,
        // A client "request changes" starts a new revision round.
        revisionRound: req.to === "design_revision" ? sql`${projects.revisionRound} + 1` : undefined,
        // Client approval locks the design version the build will use.
        approvedDesignId: req.to === "design_approved" && designId ? designId : undefined,
      })
      .where(and(eq(projects.id, projectId), eq(projects.status, from)))
      .returning();
    const p = updated[0];
    if (!p) return null; // already applied by an earlier attempt
    auditId = await writeAudit(tx, {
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
  // Ops agent (docs/09): explain failures and starter fallbacks. Fire-and-forget, never blocks the project.
  if (project) await maybeStartOpsTriage(project, from, req, auditId);
}

type ProjectRow = typeof projects.$inferSelect;
type Audience = "staff" | "client";

interface Note {
  audience: Audience;
  title: string;
  body: string;
  path: string;
}

function noteFor(p: ProjectRow, from: ProjectStatus, req: TransitionRequest): Note | null {
  const why = req.reason ? `\n\nNote: ${req.reason}` : "";
  switch (req.to) {
    case "submitted":
      return { audience: "staff", title: `CC form ${from === "changes_requested" ? "resubmitted" : "submitted"}: ${p.name}`, body: `"${p.name}" is ready for review.`, path: `/admin/projects/${p.id}` };
    case "changes_requested":
      return { audience: "client", title: "Changes requested on your website form", body: `Please update a few items on "${p.name}".${why}`, path: `/portal/projects/${p.id}` };
    case "rejected":
      return { audience: "client", title: "Update on your website project", body: `"${p.name}" could not proceed.${why}`, path: `/portal/projects/${p.id}` };
    case "approved":
      return { audience: "client", title: "Your website content was approved 🎉", body: `Great news — "${p.name}" was approved. We're designing your site now.`, path: `/portal/projects/${p.id}` };
    case "design_internal_review":
      return { audience: "staff", title: `Design ready for review: ${p.name}`, body: `A new design version for "${p.name}" is ready. Check it before sending it to the client.`, path: `/preview/${p.id}` };
    case "design_failed":
      return { audience: "staff", title: `Design generation failed: ${p.name}`, body: `${typeof req.meta?.error === "string" ? req.meta.error : "See the project for details."}`, path: `/admin/projects/${p.id}` };
    case "design_client_review":
      return { audience: "client", title: "Your website design is ready to review", body: `Open the preview of "${p.name}", leave comments on anything you'd like changed, and approve each page when you're happy.`, path: `/preview/${p.id}` };
    case "design_revision":
      return { audience: "staff", title: `Client requested design changes: ${p.name}`, body: `Revision round ${p.revisionRound} of ${p.revisionLimit}.`, path: `/preview/${p.id}` };
    case "design_approved":
      return { audience: "staff", title: `Design approved by client: ${p.name}`, body: `"${p.name}" is approved. Building the WordPress site now.`, path: `/admin/projects/${p.id}` };
    case "build_failed":
      return { audience: "staff", title: `Site build failed: ${p.name}`, body: typeof req.meta?.error === "string" ? req.meta.error : "See the project for details.", path: `/admin/projects/${p.id}` };
    case "qa":
      return { audience: "staff", title: `WordPress site built: ${p.name}`, body: `The staging site for "${p.name}" is built. Automated QA is running now.`, path: `/admin/projects/${p.id}` };
    case "qa_failed":
      return { audience: "staff", title: `QA failed: ${p.name}`, body: `${req.reason ?? "Some checks failed."} Open the QA report to see what needs fixing.`, path: `/admin/projects/${p.id}/qa` };
    case "ready_for_launch":
      if (from === "launching") {
        return { audience: "staff", title: `Launch failed: ${p.name}`, body: `${req.reason ?? "See the project for details."} Staging is unchanged; you can launch again.`, path: `/admin/projects/${p.id}` };
      }
      return { audience: "staff", title: `Ready for launch: ${p.name}`, body: `All QA checks passed for "${p.name}".`, path: `/admin/projects/${p.id}/qa` };
    case "live":
      return { audience: "client", title: "Your website is live 🎉", body: `"${p.name}" has been launched. Thank you for building it with us!`, path: `/portal/projects/${p.id}` };
    default:
      return null;
  }
}

async function notifyForTransition(p: ProjectRow, from: ProjectStatus, req: TransitionRequest, label: string) {
  const note = noteFor(p, from, req);
  if (!note) return;
  const staffRoles: Role[] = ["super_admin", "admin", "designer"];
  const recipients = await db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(
      note.audience === "staff"
        ? and(eq(memberships.organizationId, p.organizationId), inArray(memberships.role, staffRoles))
        : and(eq(memberships.organizationId, p.organizationId), eq(memberships.clientId, p.clientId)),
    );
  if (recipients.length === 0) return;

  const link = `${APP_URL}${note.path}`;
  await db.insert(notifications).values(recipients.map((r) => ({ userId: r.id, type: `project.${req.to}`, title: note.title, body: note.body, link: note.path })));

  for (const r of recipients) {
    try {
      await mailer.sendMail({
        from: process.env.MAIL_FROM ?? "ACF Builder <no-reply@acfb.localhost>",
        to: `${r.name} <${r.email}>`,
        subject: note.title,
        text: `${note.body}\n\nOpen: ${link}\n\n— ACF Builder (${label})`,
      });
    } catch (e) {
      // Email is best-effort; the in-app notification is already stored.
      console.warn("email failed", (e as Error).message);
    }
  }
}
export * from "./sites/activities";
export { previewStagingEdits, syncWpEdits } from "./sites/sync";
export { shootComment } from "./comment-shots";
export { prepareWpLogin } from "./sites/login";
export { ensureSiteGuards, setLiveLock, stagingChangedAt } from "./sites/guard";
export * from "./qa/activities";
export * from "./agent/activities";
