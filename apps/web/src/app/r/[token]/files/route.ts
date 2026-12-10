import { handleCommentUpload } from "@/lib/comment-upload";

/** Comment attachments from a guest on a public review link (their name cookie is scoped to /r). */
export async function POST(req: Request, ctx: RouteContext<"/r/[token]/files">) {
  const { token } = await ctx.params;
  return handleCommentUpload(req, token);
}
