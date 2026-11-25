import { z } from "zod";
import { deleteCommentAs, moveCommentAs, PRIORITIES, restoreCommentAs, updateCommentAs, type Actor, type Result } from "./review-core";

/** A drawing made on the design: pen / highlighter strokes in % of the pin's section (like pins). */
export const drawingSchema = z.object({
  sectionId: z.string().max(60).nullable(),
  strokes: z
    .array(
      z.object({
        tool: z.enum(["pen", "highlighter"]),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        points: z.array(z.tuple([z.number().min(-5).max(105), z.number().min(-5).max(105)])).min(2).max(600),
      }),
    )
    .max(40),
});

/** New-comment extras shared by users and guests. */
export const commentExtras = {
  attachmentIds: z.array(z.string().uuid()).max(5).optional(),
  /** Instant screenshot taken in the reviewer's browser (uploaded like an attachment). */
  screenshot: z
    .object({
      assetId: z.string().uuid(),
      width: z.number().int().min(100).max(4000),
      height: z.number().int().min(50).max(4000),
      pin: z.object({ x: z.number().min(0).max(4000), y: z.number().min(0).max(4000) }),
    })
    .nullable()
    .optional(),
  drawing: drawingSchema.nullable().optional(),
};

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
