"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db, eq, reviewLinks, withDbContext, writeAudit } from "@acfb/db";
import { applyCommentOp, commentExtras, commentOp, type CommentOp } from "@/lib/comment-ops";
import { addCommentAs, approveDesignAs, approvePageAs, PRIORITIES, requestChangesAs, type Actor, type Result } from "@/lib/review-core";
import { getGuest, resolveReviewLink, setGuest } from "@/lib/review-links";

/**
 * Actions for guests on a public review link. Every call re-validates the link (revoked /
 * expired → refused), the guest cookie, and that the design is still the current version.
 */

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{30,80}$/);

type GuestCtx = { actor: Actor; p: Awaited<ReturnType<typeof resolveReviewLink>> extends infer R ? (R extends { ok: true; project: infer P } ? P : never) : never };

/** Resolves the link + guest, then runs fn inside the link's agency (Row Level Security) context. */
async function asGuest<T>(token: string, designId: string | undefined, fn: (c: GuestCtx) => Promise<T>): Promise<T> {
  const r = await resolveReviewLink(tokenSchema.parse(token));
  if (!r.ok) throw new Error(r.reason === "expired" ? "This review link has expired." : "This review link is no longer valid.");
  const guest = await getGuest(r.link.id);
  if (!guest) throw new Error("Please enter your name and email first.");
  if (designId && designId !== r.project.currentDesignId) throw new Error("A newer version of the design is available. Refresh the page.");
  return withDbContext({ orgId: r.link.organizationId }, async () => {
    await db.update(reviewLinks).set({ lastUsedAt: new Date() }).where(eq(reviewLinks.id, r.link.id));
    return fn({ actor: { kind: "guest", linkId: r.link.id, name: guest.name, email: guest.email }, p: r.project });
  });
}

function done(token: string, projectId: string): Result {
  revalidatePath(`/r/${token}`);
  revalidatePath(`/preview/${projectId}`);
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

const fail = (e: unknown): Result => ({
  ok: false,
  // Name the field that failed (e.g. "drawing.strokes.1.points") instead of a bare "check the form".
  error: e instanceof z.ZodError ? `Couldn't save: ${e.issues[0]?.path.join(".") || "input"} — ${e.issues[0]?.message ?? "invalid"}` : (e as Error).message,
});

const guestInput = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(80),
  email: z.string().trim().toLowerCase().email("Please enter a valid email.").max(120),
});

/** Guest says who they are (recorded on every comment and approval). */
export async function startGuestReview(token: string, input: z.input<typeof guestInput>): Promise<Result> {
  try {
    const r = await resolveReviewLink(tokenSchema.parse(token));
    if (!r.ok) return { ok: false, error: r.reason === "expired" ? "This review link has expired." : "This review link is no longer valid." };
    const parsed = guestInput.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    const { name, email } = parsed.data;
    await setGuest({ linkId: r.link.id, name, email });
    const h = await headers();
    await withDbContext({ orgId: r.link.organizationId }, () => writeAudit(db, {
      organizationId: r.project.organizationId,
      actorType: "user",
      actorId: null,
      action: "review_link.guest_joined",
      entityType: "project",
      entityId: r.project.id,
      after: { name, email },
      meta: { reviewLinkId: r.link.id, ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1", userAgent: h.get("user-agent") },
    }));
    revalidatePath(`/r/${token}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const commentInput = z.object({
  designId: z.string().uuid(),
  pageSlug: z.string().regex(/^[a-z0-9-]{1,40}$/),
  sectionId: z.string().max(60).nullable(),
  anchor: z.object({ xPct: z.number().min(0).max(100), yPct: z.number().min(0).max(100), viewport: z.number().int().min(200).max(4000) }).nullable(),
  body: z.string().trim().min(1).max(2000),
  priority: z.enum(PRIORITIES).optional(),
  ...commentExtras,
});

export async function guestAddComment(token: string, input: z.input<typeof commentInput>): Promise<Result> {
  try {
    const data = commentInput.parse(input);
    return await asGuest(token, data.designId, async ({ actor, p }) => {
      const r = await addCommentAs(actor, p, data);
      return r.ok ? done(token, p.id) : r;
    });
  } catch (e) {
    return fail(e);
  }
}

export async function guestApprovePage(token: string, designId: string, pageSlug: string): Promise<Result> {
  try {
    const slug = z.string().regex(/^[a-z0-9-]{1,40}$/).parse(pageSlug);
    return await asGuest(token, z.string().uuid().parse(designId), async ({ actor, p }) => {
      const r = await approvePageAs(actor, p, designId, slug);
      return r.ok ? done(token, p.id) : r;
    });
  } catch (e) {
    return fail(e);
  }
}

export async function guestApproveDesign(token: string, designId: string): Promise<Result> {
  try {
    return await asGuest(token, z.string().uuid().parse(designId), async ({ actor, p }) => {
      const r = await approveDesignAs(actor, p, designId);
      return r.ok ? done(token, p.id) : r;
    });
  } catch (e) {
    return fail(e);
  }
}

export async function guestRequestChanges(token: string, designId: string): Promise<Result> {
  try {
    return await asGuest(token, z.string().uuid().parse(designId), async ({ actor, p }) => {
      const r = await requestChangesAs(actor, p, designId);
      return r.ok ? done(token, p.id) : r;
    });
  } catch (e) {
    return fail(e);
  }
}

/** Guest: edit, move, delete or undo-delete one of their own comments on this link. */
export async function guestChangeComment(token: string, commentId: string, op: CommentOp): Promise<Result> {
  try {
    const id = z.string().uuid().parse(commentId);
    const parsed = commentOp.parse(op);
    return await asGuest(token, undefined, async ({ actor, p }) => {
      const r = await applyCommentOp(actor, p, id, parsed);
      return r.ok ? done(token, p.id) : r;
    });
  } catch (e) {
    return fail(e);
  }
}
