import { handleCommentUpload } from "@/lib/comment-upload";

/** Comment attachments from signed-in users (guests upload through /r/<token>/files). */
export async function POST(req: Request) {
  return handleCommentUpload(req);
}
