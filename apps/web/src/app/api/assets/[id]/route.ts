import { assets, db, eq, sql, withDbContext } from "@acfb/db";
import { verifyPreviewToken } from "@acfb/shared/sign";
import { getAccessibleProject, getCurrentUser } from "@/lib/session";
import { currentGrant } from "@/lib/intake";
import { getObject } from "@/lib/storage";

export async function GET(req: Request, ctx: RouteContext<"/api/assets/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  // Access: signed preview token for this asset's project (screenshots, review links), or a signed-in user.
  const claims = verifyPreviewToken(new URL(req.url).searchParams.get("k"));
  // With a signed key there's no session: read inside the owning agency's RLS context.
  const org = claims
    ? (await withDbContext({}, () => db.execute<{ org: string | null }>(sql`select acfb_asset_org(${id}::uuid) as org`))).rows[0]?.org
    : undefined;
  if (claims && !org) return new Response("Not found", { status: 404 });
  const load = () => db.query.assets.findFirst({ where: eq(assets.id, id) });
  // Public form visitor (no account): may see their own draft's uploads.
  const u = claims ? null : await getCurrentUser();
  const grant = !claims && !u ? await currentGrant() : null;
  const a = org ? await withDbContext({ orgId: org }, load) : grant ? await withDbContext({ orgId: grant.orgId }, load) : await load();
  if (!a) return new Response("Not found", { status: 404 });

  if (claims) {
    if (claims.p !== a.projectId) return new Response("Not found", { status: 404 });
  } else if (grant) {
    if (a.projectId !== grant.projectId) return new Response("Not found", { status: 404 });
  } else {
    if (!u) return new Response("Not signed in", { status: 401 });
    if (!(await getAccessibleProject(u, a.projectId))) return new Response("Not found", { status: 404 });
  }

  const obj = await getObject(a.storageKey);
  if (!obj.Body) return new Response("Missing", { status: 404 });
  return new Response(obj.Body.transformToWebStream(), {
    headers: {
      "Content-Type": a.mime,
      "Content-Length": String(a.bytes),
      "Cache-Control": "private, max-age=3600",
      // SVGs can contain script — never render them inline as a document.
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Content-Disposition": `inline; filename="${a.fileName.replace(/"/g, "")}"`,
    },
  });
}
