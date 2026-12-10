import "server-only";
import { headers } from "next/headers";
import { and, approvals, assets, db, designComments, designs, eq, inArray, isNull, writeAudit, type CommentAttachment, type CommentDrawing, type schema } from "@acfb/db";
import { isAdmin, type ProjectStatus, type Role } from "@acfb/shared";
import type { CurrentUser } from "@/lib/session";
import { randomUUID } from "node:crypto";
import { startWorkflow, transitionProject } from "@/lib/temporal";

/**
 * Design-review rules shared by signed-in users (/preview) and guests with a public review
 * link (/r/<token>), so both paths behave identically. A guest acts as the client.
 */
export type Actor =
  | { kind: "user"; u: CurrentUser }
  | { kind: "guest"; linkId: string; name: string; email: string };

type Project = typeof schema.projects.$inferSelect;
export type Result = { ok: true } | { ok: false; error: string };

export const COMMENTABLE: ProjectStatus[] = ["design_internal_review", "design_client_review", "design_revision"];

const role = (a: Actor): Role => (a.kind === "guest" ? "client" : a.u.role);
export const actorName = (a: Actor) => (a.kind === "guest" ? a.name : a.u.name);

/** Client, guest (acts for the client) or an Admin on the client's behalf. */
export const canDecide = (a: Actor) => role(a) === "client" || isAdmin(role(a));

async function clientMeta() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1", userAgent: h.get("user-agent") };
}

function commentAuthor(a: Actor) {
  return a.kind === "guest" ? { authorId: null, reviewLinkId: a.linkId, guestName: a.name, guestEmail: a.email } : { authorId: a.u.id };
}

function approvalActor(a: Actor) {
  return a.kind === "guest"
    ? { byUserId: null, onBehalfOf: null, reviewLinkId: a.linkId, guestName: a.name, guestEmail: a.email }
    : { byUserId: a.u.id, onBehalfOf: a.u.role === "client" ? null : a.u.id };
}

/** Transition actor: guests are recorded as the client, with who they said they are in meta. */
function transitionActor(a: Actor) {
  return a.kind === "guest"
    ? { actorType: "user" as const, actorId: null, actorRole: "client" as const, guest: { name: a.name, email: a.email, reviewLinkId: a.linkId } }
    : { actorType: "user" as const, actorId: a.u.id, actorRole: a.u.role, guest: undefined };
}

export async function approvedPages(designId: string): Promise<Set<string>> {
  const rows = await db.query.approvals.findMany({ where: and(eq(approvals.targetId, designId), eq(approvals.kind, "design_page"), eq(approvals.decision, "approved")) });
  return new Set(rows.map((r) => r.pageSlug!).filter(Boolean));
}

export const PRIORITIES = ["none", "low", "medium", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface CommentData {
  designId: string;
  pageSlug: string;
  sectionId: string | null;
  anchor: { xPct: number; yPct: number; viewport: number } | null;
  body: string;
  priority?: Priority;
  /** Asset ids uploaded through /api/comment-files by this same person. */
  attachmentIds?: string[];
  drawing?: CommentDrawing | null;
  /** Instant screenshot from the reviewer's browser; without it the worker takes one. */
  screenshot?: { assetId: string; width: number; height: number; pin: { x: number; y: number } } | null;
}

/** May this person comment right now? (Shared by comments and file uploads.) */
/** Why a client can't comment right now, in words they'll understand. */
function closedReason(status: ProjectStatus): string {
  switch (status) {
    case "design_internal_review":
    case "design_generating":
    case "design_revision":
      return "The design team is preparing a new version. You'll be able to comment as soon as it's shared with you.";
    case "design_approved":
    case "provisioning":
    case "building":
    case "qa":
    case "qa_failed":
    case "ready_for_launch":
    case "live":
      return "This design has been approved, so comments are closed.";
    default:
      return "Comments are closed at this stage.";
  }
}

export function canCommentNow(a: Actor, p: Project): Result {
  if (!COMMENTABLE.includes(p.status)) return { ok: false, error: closedReason(p.status) };
  if (role(a) === "client" && p.status !== "design_client_review") return { ok: false, error: closedReason(p.status) };
  return { ok: true };
}

/** Attachments must be comment files of this project, uploaded by this same person. */
async function ownAttachments(a: Actor, p: Project, ids: string[]): Promise<CommentAttachment[] | { error: string }> {
  if (!ids.length) return [];
  const rows = await db.select().from(assets).where(and(inArray(assets.id, ids), eq(assets.projectId, p.id), eq(assets.tag, "comment")));
  const mine = rows.filter((r) =>
    a.kind === "guest"
      ? (r.sourceMeta as { reviewLinkId?: string; guestEmail?: string } | null)?.reviewLinkId === a.linkId &&
        (r.sourceMeta as { guestEmail?: string } | null)?.guestEmail === a.email.toLowerCase()
      : r.uploadedBy === a.u.id,
  );
  if (mine.length !== new Set(ids).size) return { error: "One of the attached files can't be used. Attach it again." };
  return mine.map((r) => ({ assetId: r.id, name: r.fileName, mime: r.mime, bytes: r.bytes }));
}

export async function addCommentAs(a: Actor, p: Project, data: CommentData): Promise<Result> {
  const allowed = canCommentNow(a, p);
  if (!allowed.ok) return allowed;
  const { attachmentIds, drawing, screenshot, ...rest } = data;
  const attachments = await ownAttachments(a, p, attachmentIds ?? []);
  if ("error" in attachments) return { ok: false, error: attachments.error };
  // The browser's screenshot is only used if it's this person's own image upload.
  const shotFile = screenshot ? await ownAttachments(a, p, [screenshot.assetId]) : [];
  const shot =
    screenshot && !("error" in shotFile) && shotFile[0]?.mime.startsWith("image/") && data.anchor
      ? { assetId: screenshot.assetId, width: screenshot.width, height: screenshot.height, pin: screenshot.pin, anchor: data.anchor, takenAt: new Date().toISOString() }
      : null;
  const [row] = await db.insert(designComments).values({
    ...rest,
    priority: data.priority ?? "none",
    attachments,
    drawing: drawing && drawing.strokes.length ? drawing : null,
    screenshot: shot,
    projectId: p.id,
    ...commentAuthor(a),
    round: p.revisionRound,
  }).returning({ id: designComments.id });
  // No (usable) browser screenshot: the worker takes one.
  if (row && data.anchor && !shot) void shootLater(row.id);
  return { ok: true };
}

/** Screenshot of the pinned spot, taken by the worker (commentShotWorkflow). Best effort: never blocks the comment. */
async function shootLater(commentId: string) {
  try {
    await startWorkflow("commentShotWorkflow", `cshot-${commentId}-${randomUUID()}`, { commentId });
  } catch (e) {
    console.warn("[comments] screenshot not started:", (e as Error).message);
  }
}

/* ---------- Changing a comment (markup.io style: edit, move the pin, delete + undo) ---------- */

type Comment = typeof schema.designComments.$inferSelect;

/** The author (signed-in user, or the same guest on the same link) — or an Admin. */
export function ownsComment(a: Actor, c: Comment): boolean {
  if (a.kind === "guest") return c.reviewLinkId === a.linkId && (c.guestEmail ?? "").toLowerCase() === a.email.toLowerCase();
  return c.authorId === a.u.id || isAdmin(a.u.role);
}

/** Comments can change only while they're open for this person, in the current round, on the current design. */
async function changeable(a: Actor, p: Project, commentId: string, opts: { deleted?: boolean } = {}): Promise<{ ok: true; c: Comment } | { ok: false; error: string }> {
  const c = await db.query.designComments.findFirst({ where: and(eq(designComments.id, commentId), eq(designComments.projectId, p.id)) });
  if (!c) return { ok: false, error: "Comment not found." };
  if (!ownsComment(a, c)) return { ok: false, error: "You can only change your own comments." };
  if (Boolean(c.deletedAt) !== Boolean(opts.deleted)) return { ok: false, error: opts.deleted ? "This comment isn't deleted." : "This comment was deleted." };
  if (c.designId !== p.currentDesignId || c.round !== p.revisionRound) return { ok: false, error: "This comment was already sent for changes and can't be changed now." };
  const open = canCommentNow(a, p);
  if (!open.ok) return open;
  return { ok: true, c };
}

async function auditComment(a: Actor, p: Project, action: string, c: Comment, after: Record<string, unknown>) {
  await writeAudit(db, {
    organizationId: p.organizationId,
    actorType: "user",
    actorId: a.kind === "user" ? a.u.id : null,
    action,
    entityType: "project",
    entityId: p.id,
    before: { commentId: c.id, body: c.body.slice(0, 200), priority: c.priority, anchor: c.anchor },
    after: { commentId: c.id, ...after },
    meta: a.kind === "guest" ? { guest: { name: a.name, email: a.email, reviewLinkId: a.linkId } } : undefined,
  });
}

export async function updateCommentAs(a: Actor, p: Project, commentId: string, patch: { body?: string; priority?: Priority }): Promise<Result> {
  const r = await changeable(a, p, commentId);
  if (!r.ok) return r;
  const body = patch.body?.trim();
  if (patch.body !== undefined && !body) return { ok: false, error: "A comment can't be empty. Delete it instead." };
  const set: Partial<Comment> = {};
  if (body !== undefined && body !== r.c.body) Object.assign(set, { body, editedAt: new Date() });
  if (patch.priority && patch.priority !== r.c.priority) set.priority = patch.priority;
  if (!Object.keys(set).length) return { ok: true };
  await db.update(designComments).set(set).where(eq(designComments.id, r.c.id));
  await auditComment(a, p, "comment.edited", r.c, { body: set.body?.slice(0, 200), priority: set.priority });
  return { ok: true };
}

/** Moves a pin. It stays on the layout (device) it was made on: the viewport never changes. */
export async function moveCommentAs(a: Actor, p: Project, commentId: string, to: { sectionId: string | null; xPct: number; yPct: number }): Promise<Result> {
  const r = await changeable(a, p, commentId);
  if (!r.ok) return r;
  if (!r.c.anchor) return { ok: false, error: "This comment has no pin." };
  const anchor = { xPct: to.xPct, yPct: to.yPct, viewport: r.c.anchor.viewport };
  await db.update(designComments).set({ anchor, sectionId: to.sectionId }).where(eq(designComments.id, r.c.id));
  await auditComment(a, p, "comment.moved", r.c, { anchor, sectionId: to.sectionId });
  void shootLater(r.c.id);
  return { ok: true };
}

export async function deleteCommentAs(a: Actor, p: Project, commentId: string): Promise<Result> {
  const r = await changeable(a, p, commentId);
  if (!r.ok) return r;
  await db.update(designComments).set({ deletedAt: new Date() }).where(eq(designComments.id, r.c.id));
  await auditComment(a, p, "comment.deleted", r.c, {});
  return { ok: true };
}

export async function restoreCommentAs(a: Actor, p: Project, commentId: string): Promise<Result> {
  const r = await changeable(a, p, commentId, { deleted: true });
  if (!r.ok) return r;
  await db.update(designComments).set({ deletedAt: null }).where(eq(designComments.id, r.c.id));
  await auditComment(a, p, "comment.restored", r.c, {});
  return { ok: true };
}

export async function approvePageAs(a: Actor, p: Project, designId: string, pageSlug: string): Promise<Result> {
  if (p.status !== "design_client_review") return { ok: false, error: "Pages can be approved while the design is in client review." };
  if (!canDecide(a)) return { ok: false, error: "Only the client (or an Admin on their behalf) can approve." };
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec?.pages.some((pg) => pg.slug === pageSlug)) return { ok: false, error: "Unknown page" };
  if ((await approvedPages(designId)).has(pageSlug)) return { ok: true };
  await db.insert(approvals).values({
    projectId: p.id,
    kind: "design_page",
    targetId: designId,
    pageSlug,
    decision: "approved",
    ...approvalActor(a),
    ...(await clientMeta()),
  });
  return { ok: true };
}

export async function approveDesignAs(a: Actor, p: Project, designId: string): Promise<Result> {
  if (p.status !== "design_client_review") return { ok: false, error: "The design can be approved while it is in client review." };
  if (!canDecide(a)) return { ok: false, error: "Only the client (or an Admin on their behalf) can approve." };
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec) return { ok: false, error: "Design not found" };
  // One click approves the whole design: every page not approved yet is approved now (recorded per page).
  const approved = await approvedPages(designId);
  const meta = await clientMeta();
  const missing = d.spec.pages.filter((pg) => !approved.has(pg.slug));
  if (missing.length) {
    await db.insert(approvals).values(
      missing.map((pg) => ({
        projectId: p.id,
        kind: "design_page" as const,
        targetId: designId,
        pageSlug: pg.slug,
        decision: "approved" as const,
        ...approvalActor(a),
        note: "Approved with the whole design",
        ...meta,
      })),
    );
  }
  await db.insert(approvals).values({
    projectId: p.id,
    kind: "design_full",
    targetId: designId,
    decision: "approved",
    ...approvalActor(a),
    note: `Design v${d.version} approved (all ${d.spec.pages.length} pages)${a.kind === "guest" ? ` by ${a.name} (review link)` : ""}`,
    ...meta,
  });
  const { guest, ...actor } = transitionActor(a);
  await transitionProject(p.id, { to: "design_approved", ...actor, meta: { designId, version: d.version, ...(guest ? { guest } : {}) } });
  return { ok: true };
}

export async function requestChangesAs(a: Actor, p: Project, designId: string, note?: string): Promise<Result> {
  if (p.status !== "design_client_review") return { ok: false, error: "Changes can be requested while the design is in client review." };
  if (!canDecide(a)) return { ok: false, error: "Only the client (or an Admin on their behalf) can request changes." };
  if (p.revisionRound >= p.revisionLimit) {
    return { ok: false, error: `All ${p.revisionLimit} included revision rounds are used. Please contact your project manager.` };
  }
  const open = await db
    .select({ id: designComments.id })
    .from(designComments)
    .where(and(eq(designComments.designId, designId), isNull(designComments.resolvedAt), isNull(designComments.deletedAt)));
  if (open.length === 0) return { ok: false, error: "Add at least one comment on the preview first." };
  await db.insert(approvals).values({
    projectId: p.id,
    kind: "design_full",
    targetId: designId,
    decision: "changes_requested",
    ...approvalActor(a),
    note: note ?? `${open.length} comment(s)${a.kind === "guest" ? ` from ${a.name} (review link)` : ""}`,
    ...(await clientMeta()),
  });
  const { guest, ...actor } = transitionActor(a);
  await transitionProject(p.id, {
    to: "design_revision",
    ...actor,
    reason: note,
    meta: { designId, openComments: open.length, round: p.revisionRound + 1, ...(guest ? { guest } : {}) },
  });
  return { ok: true };
}
