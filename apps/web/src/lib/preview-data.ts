import "server-only";
import { db, designComments, eq, user } from "@acfb/db";
import type { PreviewComment } from "@/app/preview/[projectId]/shell";

/** Comments on a design, with the author's name (a signed-in user, or a guest from a review link). */
export async function loadPreviewComments(designId: string): Promise<PreviewComment[]> {
  const rows = await db
    .select({ c: designComments, author: user.name })
    .from(designComments)
    .leftJoin(user, eq(user.id, designComments.authorId))
    .where(eq(designComments.designId, designId))
    .orderBy(designComments.createdAt);
  return rows.map(({ c, author }) => ({
    id: c.id,
    pageSlug: c.pageSlug,
    sectionId: c.sectionId,
    anchor: c.anchor,
    body: c.body,
    author: author ?? (c.guestName ? `${c.guestName} (via link)` : "Guest"),
    createdAt: c.createdAt.toISOString(),
    resolved: Boolean(c.resolvedAt),
  }));
}
