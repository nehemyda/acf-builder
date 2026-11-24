import { assets, db, eq } from "@acfb/db";
import { getAccessibleProject, getCurrentUser } from "@/lib/session";
import { getObject } from "@/lib/storage";

export async function GET(_req: Request, ctx: RouteContext<"/api/assets/[id]">) {
  const u = await getCurrentUser();
  if (!u) return new Response("Not signed in", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const a = await db.query.assets.findFirst({ where: eq(assets.id, id) });
  if (!a || !(await getAccessibleProject(u, a.projectId))) return new Response("Not found", { status: 404 });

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
