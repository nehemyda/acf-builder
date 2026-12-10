import "server-only";
import { verifyPreviewToken } from "@acfb/shared/sign";
import { db, designs, eq, sql, withDbContext } from "@acfb/db";
import { getAccessibleProject, getCurrentUser } from "./session";

/**
 * Loads a design for rendering. Access: a signed preview token for its project
 * (worker screenshots), or a signed-in user who can access the project.
 */
export async function loadDesignForRender(designId: string, token?: string | null) {
  if (!/^[0-9a-f-]{36}$/i.test(designId)) return null;
  const claims = verifyPreviewToken(token);
  if (claims) {
    // Signed key (worker screenshots, review links): read inside the owning agency's RLS context.
    const org = await designOrg(designId);
    if (!org) return null;
    const d = await withDbContext({ orgId: org }, () => db.query.designs.findFirst({ where: eq(designs.id, designId) }));
    return d?.spec && claims.p === d.projectId ? d : null;
  }
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d || !d.spec) return null;
  const u = await getCurrentUser();
  if (!u) return null;
  return (await getAccessibleProject(u, d.projectId)) ? d : null;
}

/** Which agency owns a design (SECURITY DEFINER lookup; reveals only the agency id). */
async function designOrg(designId: string): Promise<string | null> {
  const r = await withDbContext({}, () => db.execute<{ org: string | null }>(sql`select acfb_design_org(${designId}::uuid) as org`));
  return r.rows[0]?.org ?? null;
}
