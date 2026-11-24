"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { and, approvals, db, designComments, designs, eq, isNull, projects, sql, writeAudit } from "@acfb/db";
import { isAdmin, isStaff, type ProjectStatus } from "@acfb/shared";
import { getAccessibleProject, requireUser, type CurrentUser } from "@/lib/session";
import { transitionProject } from "@/lib/temporal";

type Result = { ok: true } | { ok: false; error: string };

const COMMENTABLE: ProjectStatus[] = ["design_internal_review", "design_client_review", "design_revision"];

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

const fail = (e: unknown): Result => ({ ok: false, error: (e as Error).message });

/* ---------- Comments ---------- */

const commentInput = z.object({
  projectId: z.string().uuid(),
  designId: z.string().uuid(),
  pageSlug: z.string().regex(/^[a-z0-9-]{1,40}$/),
  sectionId: z.string().max(60).nullable(),
  anchor: z.object({ xPct: z.number().min(0).max(100), yPct: z.number().min(0).max(100), viewport: z.number().int().min(200).max(4000) }).nullable(),
  body: z.string().trim().min(1).max(2000),
});

export async function addComment(input: z.input<typeof commentInput>): Promise<Result> {
  try {
    const data = commentInput.parse(input);
    const { u, p } = await ctx(data.projectId, data.designId);
    if (!COMMENTABLE.includes(p.status)) return { ok: false, error: "Comments are closed for this stage." };
    if (u.role === "client" && p.status !== "design_client_review") return { ok: false, error: "You can comment once the preview is shared with you." };
    await db.insert(designComments).values({ ...data, authorId: u.id, round: p.revisionRound });
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}

export async function resolveComment(projectId: string, commentId: string, resolved: boolean): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId);
    if (!isStaff(u.role)) return { ok: false, error: "Only the agency team can resolve comments." };
    await db
      .update(designComments)
      .set({ resolvedAt: resolved ? new Date() : null })
      .where(and(eq(designComments.id, commentId), eq(designComments.projectId, p.id)));
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}

/* ---------- Client approvals ---------- */

async function approvedPages(designId: string): Promise<Set<string>> {
  const rows = await db.query.approvals.findMany({ where: and(eq(approvals.targetId, designId), eq(approvals.kind, "design_page")) });
  return new Set(rows.map((r) => r.pageSlug!).filter(Boolean));
}

function canApprove(u: CurrentUser) {
  return u.role === "client" || isAdmin(u.role);
}

export async function approvePage(projectId: string, designId: string, pageSlug: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId, designId);
    if (p.status !== "design_client_review") return { ok: false, error: "Pages can be approved while the design is in client review." };
    if (!canApprove(u)) return { ok: false, error: "Only the client (or an Admin on their behalf) can approve." };
    const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
    if (!d?.spec?.pages.some((pg) => pg.slug === pageSlug)) return { ok: false, error: "Unknown page" };
    if ((await approvedPages(designId)).has(pageSlug)) return done(p.id);
    await db.insert(approvals).values({
      projectId: p.id,
      kind: "design_page",
      targetId: designId,
      pageSlug,
      decision: "approved",
      byUserId: u.id,
      onBehalfOf: u.role === "client" ? null : u.id,
      ...(await clientMeta()),
    });
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}

export async function approveDesign(projectId: string, designId: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId, designId);
    if (!canApprove(u)) return { ok: false, error: "Only the client (or an Admin on their behalf) can approve." };
    const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
    const approved = await approvedPages(designId);
    const missing = d?.spec?.pages.filter((pg) => !approved.has(pg.slug)).map((pg) => pg.title) ?? [];
    if (missing.length) return { ok: false, error: `Approve every page first. Still to approve: ${missing.join(", ")}.` };
    await db.insert(approvals).values({
      projectId: p.id,
      kind: "design_full",
      targetId: designId,
      decision: "approved",
      byUserId: u.id,
      onBehalfOf: u.role === "client" ? null : u.id,
      note: `Design v${d?.version} approved`,
      ...(await clientMeta()),
    });
    await transitionProject(p.id, { to: "design_approved", actorType: "user", actorId: u.id, actorRole: u.role, meta: { designId, version: d?.version } });
    return done(p.id);
  } catch (e) {
    return fail(e);
  }
}

export async function requestDesignChanges(projectId: string, designId: string, note?: string): Promise<Result> {
  try {
    const { u, p } = await ctx(projectId, designId);
    if (!canApprove(u)) return { ok: false, error: "Only the client (or an Admin on their behalf) can request changes." };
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
      byUserId: u.id,
      onBehalfOf: u.role === "client" ? null : u.id,
      note: note ?? `${open.length} comment(s)`,
      ...(await clientMeta()),
    });
    await transitionProject(p.id, {
      to: "design_revision",
      actorType: "user",
      actorId: u.id,
      actorRole: u.role,
      reason: note,
      meta: { designId, openComments: open.length, round: p.revisionRound + 1 },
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
