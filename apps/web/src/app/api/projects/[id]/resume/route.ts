import { NextResponse } from "next/server";
import { isAdmin } from "@acfb/shared";
import { getAccessibleProject, getCurrentUser } from "@/lib/session";
import { transitionProject } from "@/lib/temporal";

/** Resume an on-hold project to the status it had before. */
export async function POST(_req: Request, ctx: RouteContext<"/api/projects/[id]/resume">) {
  const u = await getCurrentUser();
  if (!u || !isAdmin(u.role)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const { id } = await ctx.params;
  const p = await getAccessibleProject(u, id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.status !== "on_hold" || !p.previousStatus) return NextResponse.json({ error: "Project is not on hold" }, { status: 409 });
  try {
    await transitionProject(p.id, { to: p.previousStatus, actorType: "user", actorId: u.id, actorRole: u.role, reason: "Resumed" });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
