import { z } from "zod";
import { deleteCommentAs, moveCommentAs, PRIORITIES, restoreCommentAs, updateCommentAs, type Actor, type Result } from "./review-core";

/** One change to an existing comment (markup.io style), validated the same for users and guests. */
export const commentOp = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("edit"), body: z.string().trim().min(1).max(2000).optional(), priority: z.enum(PRIORITIES).optional() }),
  z.object({ kind: z.literal("move"), sectionId: z.string().max(60).nullable(), xPct: z.number().min(0).max(100), yPct: z.number().min(0).max(100) }),
  z.object({ kind: z.literal("delete") }),
  z.object({ kind: z.literal("restore") }),
]);
export type CommentOp = z.infer<typeof commentOp>;

export function applyCommentOp(a: Actor, p: Parameters<typeof updateCommentAs>[1], commentId: string, op: CommentOp): Promise<Result> {
  switch (op.kind) {
    case "edit":
      return updateCommentAs(a, p, commentId, { body: op.body, priority: op.priority });
    case "move":
      return moveCommentAs(a, p, commentId, op);
    case "delete":
      return deleteCommentAs(a, p, commentId);
    case "restore":
      return restoreCommentAs(a, p, commentId);
  }
}
