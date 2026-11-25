import "server-only";
import { and, db, designComments, eq, isNull, user } from "@acfb/db";
import type { PreviewComment } from "@/app/preview/[projectId]/shell";

/** Who is looking — decides which comments they may edit, move or delete. */
export type CommentViewer = { userId: string; admin: boolean } | { guest: { linkId: string; email: string } | null };

/** Comments on a design (deleted ones hidden), with the author's name and what this viewer may change. */
export async function loadPreviewComments(designId: string, viewer: CommentViewer, revisionRound: number): Promise<PreviewComment[]> {
  const rows = await db
    .select({ c: designComments, author: user.name })
    .from(designComments)
    .leftJoin(user, eq(user.id, designComments.authorId))
    .where(and(eq(designComments.designId, designId), isNull(designComments.deletedAt)))
    .orderBy(designComments.createdAt);
  return rows.map(({ c, author }) => {
    const mine =
      "userId" in viewer
        ? c.authorId === viewer.userId || viewer.admin
        : Boolean(viewer.guest && c.reviewLinkId === viewer.guest.linkId && (c.guestEmail ?? "").toLowerCase() === viewer.guest.email.toLowerCase());
    return {
      id: c.id,
      pageSlug: c.pageSlug,
      sectionId: c.sectionId,
      anchor: c.anchor,
      body: c.body,
      author: author ?? (c.guestName ? `${c.guestName} (via link)` : "Guest"),
      createdAt: c.createdAt.toISOString(),
      resolved: Boolean(c.resolvedAt),
      priority: c.priority,
      edited: Boolean(c.editedAt),
      attachments: c.attachments ?? [],
      drawing: c.drawing ?? null,
      // Only if it still matches the pin (a moved pin gets a new one shortly).
      screenshot:
        c.screenshot && c.anchor && c.screenshot.anchor?.xPct === c.anchor.xPct && c.screenshot.anchor?.yPct === c.anchor.yPct
          ? { assetId: c.screenshot.assetId, width: c.screenshot.width, height: c.screenshot.height, pin: c.screenshot.pin ?? null }
          : null,
      // Only in the current round: comments already sent for changes are frozen.
      canChange: mine && c.round === revisionRound,
    };
  });
}
