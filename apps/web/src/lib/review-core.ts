import "server-only";
import { headers } from "next/headers";
import { and, approvals, db, designComments, designs, eq, isNull, type schema } from "@acfb/db";
import { isAdmin, type ProjectStatus, type Role } from "@acfb/shared";
import type { CurrentUser } from "@/lib/session";
import { transitionProject } from "@/lib/temporal";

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

export interface CommentData {
  designId: string;
  pageSlug: string;
  sectionId: string | null;
  anchor: { xPct: number; yPct: number; viewport: number } | null;
  body: string;
}

export async function addCommentAs(a: Actor, p: Project, data: CommentData): Promise<Result> {
  if (!COMMENTABLE.includes(p.status)) return { ok: false, error: "Comments are closed for this stage." };
  if (role(a) === "client" && p.status !== "design_client_review") return { ok: false, error: "You can comment once the preview is shared with you." };
  await db.insert(designComments).values({ ...data, projectId: p.id, ...commentAuthor(a), round: p.revisionRound });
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
  const approved = await approvedPages(designId);
  const missing = d?.spec?.pages.filter((pg) => !approved.has(pg.slug)).map((pg) => pg.title) ?? [];
  if (missing.length) return { ok: false, error: `Approve every page first. Still to approve: ${missing.join(", ")}.` };
  await db.insert(approvals).values({
    projectId: p.id,
    kind: "design_full",
    targetId: designId,
    decision: "approved",
    ...approvalActor(a),
    note: `Design v${d?.version} approved${a.kind === "guest" ? ` by ${a.name} (review link)` : ""}`,
    ...(await clientMeta()),
  });
  const { guest, ...actor } = transitionActor(a);
  await transitionProject(p.id, { to: "design_approved", ...actor, meta: { designId, version: d?.version, ...(guest ? { guest } : {}) } });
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
    .where(and(eq(designComments.designId, designId), isNull(designComments.resolvedAt)));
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
