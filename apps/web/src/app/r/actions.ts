"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db, eq, reviewLinks, writeAudit } from "@acfb/db";
import { addCommentAs, approveDesignAs, approvePageAs, requestChangesAs, type Actor, type Result } from "@/lib/review-core";
import { getGuest, resolveReviewLink, setGuest } from "@/lib/review-links";

/**
 * Actions for guests on a public review link. Every call re-validates the link (revoked /
 * expired → refused), the guest cookie, and that the design is still the current version.
 */

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{30,80}$/);

async function guestCtx(token: string, designId?: string) {
  const r = await resolveReviewLink(tokenSchema.parse(token));
  if (!r.ok) throw new Error(r.reason === "expired" ? "This review link has expired." : "This review link is no longer valid.");
  const guest = await getGuest(r.link.id);
  if (!guest) throw new Error("Please enter your name and email first.");
  if (designId && designId !== r.project.currentDesignId) throw new Error("A newer version of the design is available. Refresh the page.");
  await db.update(reviewLinks).set({ lastUsedAt: new Date() }).where(eq(reviewLinks.id, r.link.id));
  const actor: Actor = { kind: "guest", linkId: r.link.id, name: guest.name, email: guest.email };
  return { actor, p: r.project };
}

function done(token: string, projectId: string): Result {
  revalidatePath(`/r/${token}`);
  revalidatePath(`/preview/${projectId}`);
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

const fail = (e: unknown): Result => ({ ok: false, error: e instanceof z.ZodError ? "Please check the form." : (e as Error).message });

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
    await writeAudit(db, {
      organizationId: r.project.organizationId,
      actorType: "user",
      actorId: null,
      action: "review_link.guest_joined",
      entityType: "project",
      entityId: r.project.id,
      after: { name, email },
      meta: { reviewLinkId: r.link.id, ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1", userAgent: h.get("user-agent") },
    });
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
});

export async function guestAddComment(token: string, input: z.input<typeof commentInput>): Promise<Result> {
  try {
    const data = commentInput.parse(input);
    const { actor, p } = await guestCtx(token, data.designId);
    const r = await addCommentAs(actor, p, data);
    return r.ok ? done(token, p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

export async function guestApprovePage(token: string, designId: string, pageSlug: string): Promise<Result> {
  try {
    const { actor, p } = await guestCtx(token, z.string().uuid().parse(designId));
    const r = await approvePageAs(actor, p, designId, z.string().regex(/^[a-z0-9-]{1,40}$/).parse(pageSlug));
    return r.ok ? done(token, p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

export async function guestApproveDesign(token: string, designId: string): Promise<Result> {
  try {
    const { actor, p } = await guestCtx(token, z.string().uuid().parse(designId));
    const r = await approveDesignAs(actor, p, designId);
    return r.ok ? done(token, p.id) : r;
  } catch (e) {
    return fail(e);
  }
}

export async function guestRequestChanges(token: string, designId: string): Promise<Result> {
  try {
    const { actor, p } = await guestCtx(token, z.string().uuid().parse(designId));
    const r = await requestChangesAs(actor, p, designId);
    return r.ok ? done(token, p.id) : r;
  } catch (e) {
    return fail(e);
  }
}
