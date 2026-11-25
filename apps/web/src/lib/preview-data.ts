import "server-only";
import { and, db, designComments, eq, inArray, isNull, user } from "@acfb/db";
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
  // Names of team members who marked comments done by hand.
  const resolverIds = [...new Set(rows.map((r) => r.c.resolvedBy).filter((x): x is string => Boolean(x)))];
  const resolvers = resolverIds.length ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, resolverIds)) : [];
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
      /** Marked done by hand (no design change) — who did it. */
      markedDoneBy: c.resolvedAt && c.resolvedBy ? (resolvers.find((r) => r.id === c.resolvedBy)?.name ?? "the team") : null,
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
      // The AI's note on a comment it couldn't apply in the last revision (it stayed open).
      aiOutcome: c.aiOutcome && c.aiOutcome.designId === designId ? { done: c.aiOutcome.done, change: c.aiOutcome.change } : null,
    };
  });
}

/** Comments the AI applied to make this design version: per-pin summaries for the next review. */
export interface AppliedChange {
  id: string;
  body: string;
  author: string;
  change: string;
  device: number | null;
  screenshot: { assetId: string; width: number; height: number; pin: { x: number; y: number } | null } | null;
}

export async function loadAppliedChanges(designId: string): Promise<AppliedChange[]> {
  const rows = await db
    .select({ c: designComments, author: user.name })
    .from(designComments)
    .leftJoin(user, eq(user.id, designComments.authorId))
    .where(and(eq(designComments.resolvedInDesignId, designId), isNull(designComments.deletedAt)))
    .orderBy(designComments.createdAt);
  return rows
    .filter(({ c }) => c.aiOutcome?.done)
    .map(({ c, author }) => ({
      id: c.id,
      body: c.body,
      author: author ?? (c.guestName ? `${c.guestName} (via link)` : "Guest"),
      change: c.aiOutcome!.change,
      device: c.anchor?.viewport ?? null,
      screenshot: c.screenshot ? { assetId: c.screenshot.assetId, width: c.screenshot.width, height: c.screenshot.height, pin: c.screenshot.pin ?? null } : null,
    }));
}
