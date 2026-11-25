/**
 * Revises one composed section from feedback (client comments, self-review, agent).
 * Works on the wire format so the schema stays small enough for Gemini.
 */
import type { ComposedFields, DesignSpec } from "@acfb/design-spec";
import type { Session } from "../gemini";
import { imageLegend, type NoteImage } from "./images";
import { describeCards } from "./direction";
import { knowledge } from "./knowledge";
import { normalizeComposed, toWire } from "./normalize";
import { OUTPUT_FORMAT, parseWire } from "./wire";

/** The AI's report on one reviewer comment. */
export interface AppliedNote {
  id: string;
  done: boolean;
  /** One short sentence: what changed, or why it wasn't changed. */
  change: string;
}

/** Reads the AI's per-comment report from its JSON answer (lenient). */
export function readApplied(raw: unknown, ids: string[]): AppliedNote[] {
  const list = (raw && typeof raw === "object" ? (raw as Record<string, unknown>).applied : null) as unknown;
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => x as Record<string, unknown>)
    .filter((x) => typeof x?.id === "string" && ids.includes(x.id as string))
    .map((x) => ({ id: x.id as string, done: x.done !== false, change: String(x.change ?? "").slice(0, 240) }));
}

/** Prompt lines for numbered reviewer comments + the per-comment report they must return. */
export function reportInstruction(ids: string[]) {
  return ids.length
    ? `\nAlso add to the JSON a field "applied": one entry per reviewer comment id (${ids.join(", ")}): {"id": "<id>", "done": true|false, "change": "one short sentence the client will read: what you changed, or why you could not (e.g. needs a real photo, outside this section)"}. "done" is true ONLY if you changed the design for that comment; a comment you ignored, couldn't do or that asks for nothing is "done": false.`
    : "";
}

export async function reviseComposed(
  ai: Session,
  spec: DesignSpec,
  fields: ComposedFields,
  background: string,
  notes: string[],
  ctx: {
    pageTitle: string;
    photos: string[];
    photoIds: Set<string>;
    links: string[];
    images?: NoteImage[];
    /** Reviewer comment ids, one per note: the AI reports back on each (done / not done + what changed). */
    noteIds?: string[];
  },
): Promise<{ fields: ComposedFields | null; problems: string[]; applied: AppliedNote[] }> {
  const direction = spec.direction
    ? `${describeCards(spec.direction.cards)}\nConcept: ${spec.direction.concept}\nSignature move: ${spec.direction.signature}`
    : "(no recorded direction — keep the current look)";
  const prompt = `## Design direction (fixed)
${direction}
Fonts: ${spec.tokens.fonts.heading} / ${spec.tokens.fonts.body}. Mask: ${spec.tokens.mask ?? "default"}. Motion: ${spec.tokens.motion ?? "calm"}.

## Revise this section on the "${ctx.pageTitle}" page (background: ${background})
Do exactly what the feedback asks; keep everything else (structure, copy, motion) as it is.
Feedback:
${notes.map((n, i) => `- ${ctx.noteIds?.[i] ? `[${ctx.noteIds[i]}] ` : ""}${n}`).join("\n")}

Current section:
${JSON.stringify(toWire(fields))}

Client photos you may use as "img" (id): ${ctx.photos.length ? ctx.photos.join("; ") : "none"}
Site links: ${ctx.links.join(", ")}

Based on the above, return the full revised section (same node ids where nodes are unchanged).`;
  // Photos already placed in this section (client or stock) stay valid ids, so a revision keeps them.
  const known = new Set(ctx.photoIds);
  for (const n of fields.nodes) if (n.image?.assetId) known.add(n.image.assetId);
  let problems: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = `${attempt === 0 ? prompt : `${prompt}\n\nYour previous attempt was invalid:\n${problems.map((p) => `- ${p}`).join("\n")}`}${
        ctx.images?.length ? imageLegend(ctx.images) : ""
      }\n\n${OUTPUT_FORMAT}${reportInstruction(ctx.noteIds ?? [])}`;
      const raw = await ai.json(knowledge("section"), ctx.images?.length ? { text, images: ctx.images } : text);
      const wire = parseWire(raw);
      const r = normalizeComposed(wire, fields.role, known);
      if (r.ok && r.fields) return { fields: r.fields, problems: r.issues.map((i) => i.message), applied: readApplied(raw, ctx.noteIds ?? []) };
      problems = r.issues.filter((i) => i.level === "error").map((i) => `${i.node ?? ""} ${i.message}`.trim());
    } catch (e) {
      problems = [(e as Error).message.slice(0, 200)];
    }
  }
  return { fields: null, problems, applied: [] };
}
