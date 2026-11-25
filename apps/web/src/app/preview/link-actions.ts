"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, db, eq, isNull, reviewLinks, writeAudit } from "@acfb/db";
import { isStaff } from "@acfb/shared";
import { newReviewToken, REVIEW_LINK_DAYS, reviewLinkUrl } from "@/lib/review-links";
import { getAccessibleProject, requireUser } from "@/lib/session";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const id = z.string().uuid();

/** Creates the project's public review link. A new link replaces (revokes) the previous one. */
export async function createReviewLink(projectId: string): Promise<Result<{ url: string }>> {
  try {
    const u = await requireUser();
    if (!isStaff(u.role)) return { ok: false, error: "Agency team only." };
    const p = await getAccessibleProject(u, id.parse(projectId));
    if (!p) return { ok: false, error: "Project not found" };
    const { token, tokenHash, tokenEnc } = newReviewToken();
    const expiresAt = new Date(Date.now() + REVIEW_LINK_DAYS * 24 * 3600 * 1000);
    await db.transaction(async (tx) => {
      const revoked = await tx
        .update(reviewLinks)
        .set({ revokedAt: new Date() })
        .where(and(eq(reviewLinks.projectId, p.id), isNull(reviewLinks.revokedAt)))
        .returning({ id: reviewLinks.id });
      const [l] = await tx
        .insert(reviewLinks)
        .values({ organizationId: p.organizationId, projectId: p.id, tokenHash, tokenEnc, createdBy: u.id, expiresAt })
        .returning({ id: reviewLinks.id });
      await writeAudit(tx, {
        organizationId: p.organizationId,
        actorType: "user",
        actorId: u.id,
        action: "review_link.created",
        entityType: "project",
        entityId: p.id,
        after: { reviewLinkId: l!.id, expiresAt: expiresAt.toISOString() },
        meta: revoked.length ? { replaced: revoked.map((r) => r.id) } : undefined,
      });
    });
    revalidatePath(`/preview/${p.id}`);
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true, url: reviewLinkUrl(token) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function revokeReviewLink(projectId: string, linkId: string): Promise<Result> {
  try {
    const u = await requireUser();
    if (!isStaff(u.role)) return { ok: false, error: "Agency team only." };
    const p = await getAccessibleProject(u, id.parse(projectId));
    if (!p) return { ok: false, error: "Project not found" };
    await db.transaction(async (tx) => {
      const rows = await tx
        .update(reviewLinks)
        .set({ revokedAt: new Date() })
        .where(and(eq(reviewLinks.id, id.parse(linkId)), eq(reviewLinks.projectId, p.id), isNull(reviewLinks.revokedAt)))
        .returning({ id: reviewLinks.id });
      if (rows.length) {
        await writeAudit(tx, {
          organizationId: p.organizationId,
          actorType: "user",
          actorId: u.id,
          action: "review_link.revoked",
          entityType: "project",
          entityId: p.id,
          after: { reviewLinkId: linkId },
        });
      }
    });
    revalidatePath(`/preview/${p.id}`);
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
