import { NextResponse } from "next/server";
import { intakeOrg, setGrantCookie, verifyGrant } from "@/lib/intake";

/** "Continue later" link from the email: puts the signed grant back in this browser. */
export async function GET(req: Request, ctx: RouteContext<"/start/[org]/continue">) {
  const { org: slug } = await ctx.params;
  const url = new URL(req.url);
  const g = url.searchParams.get("g");
  const org = await intakeOrg(slug);
  const grant = verifyGrant(g);
  if (org && grant && grant.orgId === org.id) await setGrantCookie(g!);
  return NextResponse.redirect(new URL(`/start/${slug}`, url));
}
