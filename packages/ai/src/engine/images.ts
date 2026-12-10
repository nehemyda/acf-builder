/**
 * Images sent to the AI with reviewer comments (screenshots of pinned spots, reference images),
 * labelled per comment. Shared by gemini.ts and engine/revise.ts.
 */
/** An image sent with a reviewer comment; `label` says what it is (shown to the AI). */
export interface NoteImage {
  data: Uint8Array;
  mediaType: string;
  label?: string;
}

/**
 * Images for one section's comments, fairly shared: every comment first gets its first two
 * (screenshot + first reference image), then extra ones fill up to `max`. Each is labelled with
 * the comment id it belongs to, so the AI knows which image goes with which comment.
 */
export function sectionImageSet(items: { id: string; images?: NoteImage[] }[], max = 10): NoteImage[] {
  const out: NoteImage[] = [];
  for (const pass of [0, 1]) {
    for (const it of items) {
      const imgs = it.images ?? [];
      const take = pass === 0 ? imgs.slice(0, 2) : imgs.slice(2);
      for (const im of take) if (out.length < max) out.push({ ...im, label: `${im.label ?? "image"} for comment [${it.id}]` });
    }
  }
  return out;
}

/** Prompt text listing which image belongs to which comment. */
export function imageLegend(images: NoteImage[]): string {
  return `\n\n${images.length} image(s) follow, in this order:\n${images.map((im, i) => `- Image ${i + 1}: ${im.label ?? "image"}`).join("\n")}
Screenshots show the pinned spot (a red numbered pin marks it). Reference images are examples from the reviewer: follow their style/idea, but don't copy text or logos from them.`;
}

