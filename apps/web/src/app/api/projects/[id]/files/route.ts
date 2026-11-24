import { getAccessibleProject, getCurrentUser } from "@/lib/session";
import { getObject } from "@/lib/storage";
import { isStaff } from "@acfb/shared";

/**
 * Streams a generated project file (QA screenshots / diffs, agent before/after shots).
 * Only keys under this project's qa/ or agent/ prefix are allowed. Staff only.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/projects/[id]/files">) {
  const u = await getCurrentUser();
  if (!u || !isStaff(u.role)) return new Response("Not found", { status: 404 });
  const { id } = await ctx.params;
  const p = await getAccessibleProject(u, id);
  if (!p) return new Response("Not found", { status: 404 });
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const prefix = `org/${p.organizationId}/projects/${p.id}/`;
  if (!key.startsWith(prefix) || !/^(qa|agent|designs)\//.test(key.slice(prefix.length)) || key.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const obj = await getObject(key);
  if (!obj.Body) return new Response("Not found", { status: 404 });
  return new Response(obj.Body.transformToWebStream(), {
    headers: { "Content-Type": obj.ContentType ?? "image/png", "Cache-Control": "private, max-age=3600" },
  });
}
