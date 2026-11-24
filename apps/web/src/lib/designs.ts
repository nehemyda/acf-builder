import "server-only";
import { verifyPreviewToken } from "@acfb/shared/sign";
import { db, designs, eq } from "@acfb/db";
import { getAccessibleProject, getCurrentUser } from "./session";

/**
 * Loads a design for rendering. Access: a signed preview token for its project
 * (worker screenshots), or a signed-in user who can access the project.
 */
export async function loadDesignForRender(designId: string, token?: string | null) {
  if (!/^[0-9a-f-]{36}$/i.test(designId)) return null;
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d || !d.spec) return null;
  const claims = verifyPreviewToken(token);
  if (claims) return claims.p === d.projectId ? d : null;
  const u = await getCurrentUser();
  if (!u) return null;
  return (await getAccessibleProject(u, d.projectId)) ? d : null;
}
