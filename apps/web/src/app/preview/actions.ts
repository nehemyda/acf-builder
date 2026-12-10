"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { and, approvals, db, designComments, designs, eq, projects, sql, writeAudit } from "@acfb/db";
import { clientApprovalRequired } from "@acfb/db/settings";
import { isAdmin, isStaff } from "@acfb/shared";
import { applyCommentOp, commentExtras, commentOp, type CommentOp } from "@/lib/comment-ops";
import { addCommentAs, approveDesignAs, approvePageAs, PRIORITIES, requestChangesAs } from "@/lib/review-core";
import { getAccessibleProject, requireUser } from "@/lib/session";
import { transitionProject } from "@/lib/temporal";

type Result = { ok: true } | { ok: false; error: string };

async function ctx(projectId: string, designId?: string) {
  const u = await requireUser();
  const p = await getAccessibleProject(u, projectId);
  if (!p) throw new Error("Project not found");
  if (designId && designId !== p.currentDesignId) throw new Error("This is not the current design version. Refresh the page.");
  return { u, p };
}

async function clientMeta() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1", userAgent: h.get("user-agent") };
}

function done(projectId: string): Result {
  revalidatePath(`/preview/${projectId}`);
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath(`/portal/projects/${projectId}`);
  return { ok: true };
}

const fail = (e: unknown): Result => ({
  ok: false,
  // Name the field that failed (e.g. "drawing.strokes.1.points") instead of a bare "check the form".
  error: e instanceof z.ZodError ? `Couldn't save: ${e.issues[0]?.path.join(".") || "input"} — ${e.issues[0]?.message ?? "invalid"}` : (e as Error).message,
});

/* ---------- Comments ---------- */

const commentInput = z.object({
  projectId: z.string().uuid(),
  designId: z.string().uuid(),
  pageSlug: z.string().regex(/^[a-z0-9-]{1,40}$/),
  sectionId: z.string().max(60).nullable(),
  anchor: z.object({ xPct: z.number().min(0).max(100), yPct: z.number().min(0).max(100), viewport: z.number().int().min(200).max(4000) }).nullable(),
  body: z.string().trim().min(1).max(2000),
  priority: z.enum(PRIORITIES).optional(),
  ...commentExtras,
});

export async function addComment(input: z.input<typeof commentInput>): Promise<Result> {
  try {
    const { projectId, ...data } = commentInput.parse(input);
    const { u, p } = await ctx(projectId, data.designId);
    const r = await addCommentAs({ kind: "user", u }, p, data);
    return r.ok ? done(p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

/** Edit, move the pin, delete or undo-delete one of your comments (Admins: any comment). */
export async function changeComment(projectId: string, commentId: string, op: CommentOp): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId);
    const r = await applyCommentOp({ kind: "user", u }, p, z.string().uuid().parse(commentId), commentOp.parse(op));
    return r.ok ? done(p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

export async function resolveComment(projectId: string, commentId: string, resolved: boolean): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId);
    if (!isStaff(u.role)) return { ok: false, error: "Only the agency team can mark comments done." };
    // "Mark as done" by hand: no design change is made (the AI only works on open comments).
    const [row] = await db
      .update(designComments)
      .set(resolved ? { resolvedAt: new Date(), resolvedBy: u.id, resolvedInDesignId: null } : { resolvedAt: null, resolvedBy: null })
      .where(and(eq(designComments.id, commentId), eq(designComments.projectId, p.id)))
      .returning({ id: designComments.id, body: designComments.body });
    if (row) {
      await writeAudit(db, {
        organizationId: p.organizationId,
        actorType: "user",
        actorId: u.id,
        action: resolved ? "comment.marked_done" : "comment.reopened",
        entityType: "project",
        entityId: p.id,
        after: { commentId: row.id, body: row.body.slice(0, 200) },
      });
    }
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}

/* ---------- Client approvals (rules in lib/review-core.ts, shared with public review links) ---------- */

export async function approvePage(projectId: string, designId: string, pageSlug: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId, designId);
    const r = await approvePageAs({ kind: "user", u }, p, designId, pageSlug);
    return r.ok ? done(p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

export async function approveDesign(projectId: string, designId: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId, designId);
    const r = await approveDesignAs({ kind: "user", u }, p, designId);
    return r.ok ? done(p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

export async function requestDesignChanges(projectId: string, designId: string, note?: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId, designId);
    const r = await requestChangesAs({ kind: "user", u }, p, designId, note);
    return r.ok ? done(p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

/**
 * Client approval OFF: an Admin approves the design in internal review and the WordPress build
 * starts. The worker re-checks the setting when it writes the status.
 */
export async function approveAndBuild(projectId: string, designId: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId, designId);
    if (!isAdmin(u.role)) return { ok: false, error: "Admins only." };
    if (p.status !== "design_internal_review") return { ok: false, error: "Approve & build is available in internal review." };
    if ((await clientApprovalRequired(p.id)).required) return { ok: false, error: "Client approval is ON for this project. Send the preview to the client, or turn it off first." };
    const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
    await db.insert(approvals).values({
      projectId: p.id,
      kind: "design_full",
      targetId: designId,
      decision: "approved",
      byUserId: u.id,
      onBehalfOf: u.id,
      note: `Design v${d?.version} approved by ${u.name} (client approval off)`,
      ...(await clientMeta()),
    });
    await transitionProject(p.id, {
      to: "design_approved",
      actorType: "user",
      actorId: u.id,
      actorRole: u.role,
      meta: { designId, version: d?.version, clientApproval: "off" },
    });
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}

/* ---------- Staff ---------- */

const staffInput = z.object({
  projectId: z.string().uuid(),
  to: z.enum(["design_generating", "design_client_review", "design_internal_review"]),
  instructions: z.string().trim().max(1500).optional(),
  onlyPage: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
});

/** Regenerate / apply revision with AI / retry / send to client / mark revision done. */
export async function staffDesignAction(input: z.input<typeof staffInput>): Promise<Result> {
  try {
    const data = staffInput.parse(input);
    const { u, p } = await ctx(data.projectId);
    if (!isStaff(u.role)) return { ok: false, error: "Agency team only." };
    await transitionProject(p.id, {
      to: data.to,
      actorType: "user",
      actorId: u.id,
      actorRole: u.role,
      reason: data.instructions,
      meta: { instructions: data.instructions, onlyPage: data.onlyPage, designId: p.currentDesignId },
    });
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}

export async function grantExtraRound(projectId: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId);
    if (!isAdmin(u.role)) return { ok: false, error: "Admins only." };
    const [row] = await db
      .update(projects)
      .set({ revisionLimit: sql`${projects.revisionLimit} + 1` })
      .where(eq(projects.id, p.id))
      .returning({ revisionLimit: projects.revisionLimit });
    await writeAudit(db, {
      organizationId: p.organizationId,
      actorType: "user",
      actorId: u.id,
      action: "project.revision_round_granted",
      entityType: "project",
      entityId: p.id,
      before: { revisionLimit: p.revisionLimit },
      after: { revisionLimit: row?.revisionLimit },
    });
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}
