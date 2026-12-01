/**
 * Curated Google Fonts with the weights/italics Google actually serves
 * (verified against fonts.googleapis.com/css2 on 2026-11-25). Requesting a weight
 * a family doesn't have makes the whole css2 request fail, so we only ask for these.
 */
export const FONT_META = {
  // v1 pool
  Inter: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Poppins: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Montserrat: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "DM Sans": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Manrope: { w: [300, 400, 500, 600, 700, 800], i: false, kind: "sans" },
  "Plus Jakarta Sans": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Outfit: { w: [300, 400, 500, 600, 700, 800], i: false, kind: "sans" },
  "Work Sans": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Nunito: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Raleway: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Playfair Display": { w: [400, 500, 600, 700, 800], i: true, kind: "serif" },
  Lora: { w: [400, 500, 600, 700], i: true, kind: "serif" },
  Merriweather: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "serif" },
  "Source Serif 4": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "serif" },
  "Libre Baskerville": { w: [400, 500, 600, 700], i: true, kind: "serif" },
  "Cormorant Garamond": { w: [300, 400, 500, 600, 700], i: true, kind: "serif" },
  // v2 pool (knowledge/09-direction-deck.md)
  Fraunces: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "serif" },
  Newsreader: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "serif" },
  "Instrument Serif": { w: [400], i: true, kind: "serif" },
  Figtree: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "DM Serif Display": { w: [400], i: true, kind: "serif" },
  "Bodoni Moda": { w: [400, 500, 600, 700, 800], i: true, kind: "serif" },
  Karla: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Albert Sans": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "EB Garamond": { w: [400, 500, 600, 700, 800], i: true, kind: "serif" },
  "Libre Caslon Display": { w: [400], i: false, kind: "serif" },
  Jost: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Hanken Grotesk": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Bricolage Grotesque": { w: [300, 400, 500, 600, 700, 800], i: false, kind: "sans" },
  "Familjen Grotesk": { w: [400, 500, 600, 700], i: true, kind: "sans" },
  "Schibsted Grotesk": { w: [400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Inter Tight": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Public Sans": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Syne: { w: [400, 500, 600, 700, 800], i: false, kind: "sans" },
  Unbounded: { w: [300, 400, 500, 600, 700, 800], i: false, kind: "sans" },
  Sora: { w: [300, 400, 500, 600, 700, 800], i: false, kind: "sans" },
  Lexend: { w: [300, 400, 500, 600, 700, 800], i: false, kind: "sans" },
  "Big Shoulders Display": { w: [300, 400, 500, 600, 700, 800], i: false, kind: "sans" },
  Oswald: { w: [300, 400, 500, 600, 700], i: false, kind: "sans" },
  Anton: { w: [400], i: false, kind: "sans" },
  Archivo: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Barlow: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Epilogue: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Gelasio: { w: [400, 500, 600, 700], i: true, kind: "serif" },
  Literata: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "serif" },
  "Source Sans 3": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Nunito Sans": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Space Mono": { w: [400, 700], i: true, kind: "mono" },
  "JetBrains Mono": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "mono" },
  "Space Grotesk": { w: [300, 400, 500, 600, 700], i: false, kind: "sans" },
  // Common on existing sites and templates (clone mode keeps the source's font when we serve it).
  Quicksand: { w: [300, 400, 500, 600, 700], i: false, kind: "sans" },
  Roboto: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  "Open Sans": { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Lato: { w: [300, 400, 700], i: true, kind: "sans" },
  Rubik: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
  Mulish: { w: [300, 400, 500, 600, 700, 800], i: true, kind: "sans" },
} as const satisfies Record<string, { w: readonly number[]; i: boolean; kind: "sans" | "serif" | "mono" }>;

export type FontName = keyof typeof FONT_META;
export const FONTS = Object.keys(FONT_META) as [FontName, ...FontName[]];

/** Closest weight a family actually has. */
export function nearestWeight(font: string, weight: number): number {
  const ws = (FONT_META as Record<string, { w: readonly number[] }>)[font]?.w ?? [400, 700];
  return ws.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
}

/** css2 URL for a set of families, requesting only weights they have (+ italic 400 where available). */
export function googleFontsUrl(fonts: string[]): string {
  const fams = Array.from(new Set(fonts));
  const q = fams.map((f) => {
    const m = (FONT_META as Record<string, { w: readonly number[]; i: boolean }>)[f] ?? { w: [400, 700], i: false };
    const name = encodeURIComponent(f).replace(/%20/g, "+");
    if (!m.i) return `family=${name}:wght@${m.w.join(";")}`;
    const tuples = [...m.w.map((w) => `0,${w}`), "1,400"];
    return `family=${name}:ital,wght@${tuples.join(";")}`;
  });
  return `https://fonts.googleapis.com/css2?${q.join("&")}&display=swap`;
}
