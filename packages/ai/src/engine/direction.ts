/**
 * The direction deck (knowledge/09-direction-deck.md): code deals one card per axis,
 * seeded and history-aware, so consecutive sites differ. Gemini art-directs within
 * the dealt cards — it does not pick them (asking an LLM to "be unique" doesn't work; docs/08 §1).
 */
import type { Direction, FontName } from "@acfb/design-spec";

export const HERO_CARDS = ["split-asym", "full-bleed", "typographic", "editorial", "poster", "collage", "centered-stage"] as const;
export const PALETTE_CARDS = ["light-crisp", "light-warm", "tonal", "color-block", "dark-anchor", "dark-first", "monochrome-accent", "sunlit"] as const;
export const MOTIF_CARDS = ["watermark-type", "oversized-numerals", "hairline-rules", "dot-grid", "brand-shape", "circular-badge", "grain", "color-blocks", "none"] as const;
export const LAYOUT_CARDS = ["offset-columns", "bento", "editorial-grid", "edge-bleed", "stacked-panels", "centered-axis"] as const;
export const MASK_CARDS = ["arch", "pill", "soft", "corner", "circle", "sharp", "cut"] as const;
export const DENSITY_CARDS = ["airy", "balanced", "compact"] as const;
export const MOTION_CARDS = ["calm", "crisp", "editorial", "energetic"] as const;

/** Type pairing families → display and body pools (all in FONT_META). */
/**
 * `accent` = the italic second voice of two-tone headings (`*phrase*`, knowledge/15). Serif families
 * use their own italic (no accent); sans families borrow a serif italic, like "Your outdoors. *Our expertise.*"
 */
export const TYPE_CARDS: Record<string, { display: FontName[]; body: FontName[]; weights: ("300" | "400" | "500" | "600" | "700" | "800")[]; upper?: boolean; accent?: FontName[] }> = {
  "modern-serif": { display: ["Fraunces", "Newsreader", "Instrument Serif", "Literata"], body: ["Manrope", "Figtree", "DM Sans", "Albert Sans"], weights: ["400", "500"] },
  "high-contrast-serif": { display: ["Playfair Display", "DM Serif Display", "Bodoni Moda"], body: ["Karla", "Work Sans", "Albert Sans", "Hanken Grotesk"], weights: ["400", "500"] },
  "classic-serif": { display: ["Cormorant Garamond", "EB Garamond", "Libre Caslon Display"], body: ["Jost", "Hanken Grotesk", "Public Sans"], weights: ["400", "500"] },
  grotesk: { display: ["Bricolage Grotesque", "Familjen Grotesk", "Schibsted Grotesk"], body: ["Inter Tight", "Public Sans", "Figtree"], weights: ["600", "700", "800"], accent: ["Instrument Serif", "Lora", "Newsreader"] },
  geometric: { display: ["Sora", "Lexend", "Syne", "Unbounded"], body: ["Outfit", "Plus Jakarta Sans", "DM Sans"], weights: ["500", "600", "700"], accent: ["Lora", "Instrument Serif", "Fraunces"] },
  condensed: { display: ["Big Shoulders Display", "Oswald", "Anton"], body: ["Archivo", "Barlow", "Public Sans"], weights: ["600", "700", "800"], upper: true },
  humanist: { display: ["Epilogue", "Gelasio", "Literata"], body: ["Source Sans 3", "Nunito Sans", "Figtree"], weights: ["500", "600"], accent: ["Lora", "Newsreader"] },
  "mono-accent": { display: ["Schibsted Grotesk", "Familjen Grotesk", "Space Grotesk"], body: ["Inter Tight", "Public Sans"], weights: ["600", "700"], accent: ["Instrument Serif", "Newsreader"] },
};
export const TYPE_KEYS = Object.keys(TYPE_CARDS);

export type Cards = Direction["cards"];

export interface DealInput {
  industry: string;
  /** Number of usable client photos. */
  clientPhotos: number;
  /** Stock photos are available (Pexels/Unsplash key). */
  stock: boolean;
  /** Style keywords from the CC form (e.g. "warm", "bold"). */
  style: string[];
  /** The org's recent directions, newest first. */
  history: Cards[];
  seed: number;
}

/* ---------- seeded RNG (mulberry32) ---------- */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SERIOUS = /dental|medical|clinic|health|doctor|law|legal|attorney|account|finance|insurance|bank|therapy|pharma|vet/i;
const TECHY = /tech|software|saas|agency|studio|bar|club|night|gym|fitness|sport|tattoo|gaming/i;
/** Calm, sensory businesses: elegance and rest (knowledge/07: light or italic serif display, calm motion). */
const CALM = /spa|wellness|salon|beauty|massage|yoga|pilates|retreat|esthetic|skin|nail|florist|bridal|boutique hotel/i;
const CALM_TYPES = ["modern-serif", "high-contrast-serif", "classic-serif", "humanist"];
/** Trades and home services: sturdy, direct (knowledge/13 trades: sharp or slightly rounded, sturdy sans). */
const STURDY = /trades|plumb|electric|hvac|heating|roof|contractor|landscap|cleaning|pest|painting|handyman|construction|auto repair|mechanic/i;

/** Industry/brand fit: allowed cards per axis (knowledge/09 "Fit rules"). */
function allowed(input: DealInput) {
  const serious = SERIOUS.test(input.industry);
  const techy = TECHY.test(input.industry);
  const bold = input.style.some((s) => /bold|modern|edgy|energetic|playful/i.test(s));
  // Calm industries keep calm cards unless the client explicitly asked for a bold brand.
  const calm = CALM.test(input.industry) && !input.style.some((s) => /bold|edgy|energetic|playful/i.test(s));
  const sturdy = STURDY.test(input.industry);
  const photos = input.clientPhotos + (input.stock ? 3 : 0);
  return {
    hero: HERO_CARDS.filter((c) => {
      if (photos < 3 && (c === "full-bleed" || c === "collage")) return false;
      // House style (knowledge/15): with real photos the hero shows them; type-only heroes need an edgy/playful brief.
      if (photos >= 3 && (c === "poster" || c === "typographic") && !input.style.some((s) => /edgy|playful|experimental/i.test(s))) return false;
      if (serious && !bold && c === "poster") return false;
      if (calm && c === "poster") return false;
      return true;
    }),
    palette: PALETTE_CARDS.filter((c) => !(c === "dark-first" && !techy && !bold) && !(serious && c === "color-block" && !bold) && !(calm && c === "color-block")),
    type: TYPE_KEYS.filter(
      (c) => !(serious && !bold && (c === "condensed" || c === "mono-accent")) && !(c === "mono-accent" && !techy) && !(calm && !CALM_TYPES.includes(c)) && !(sturdy && (c === "classic-serif" || c === "high-contrast-serif")),
    ),
    mask: MASK_CARDS.filter((c) => !(serious && !bold && c === "cut") && !(sturdy && (c === "arch" || c === "pill" || c === "circle"))),
    motif: MOTIF_CARDS.filter((c) => !(calm && (c === "oversized-numerals" || c === "color-blocks"))),
    density: DENSITY_CARDS.filter((c) => !(calm && c === "compact")),
    motion: MOTION_CARDS.filter((c) => !(serious && c === "energetic") && !(calm && (c === "energetic" || c === "crisp"))),
    layout: LAYOUT_CARDS,
  };
}

/** Recent-use penalty: a card used in the last 5 directions is less likely; max twice. */
function pick<T extends string>(cards: readonly T[], used: T[], r: () => number): T {
  const counts = new Map<T, number>();
  used.forEach((u, i) => counts.set(u, (counts.get(u) ?? 0) + (i === 0 ? 2 : 1)));
  const pool = cards.filter((c) => (counts.get(c) ?? 0) < 2);
  const list = pool.length ? pool : [...cards];
  const weights = list.map((c) => 1 / (1 + (counts.get(c) ?? 0) * 2));
  const total = weights.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < list.length; i++) {
    x -= weights[i]!;
    if (x <= 0) return list[i]!;
  }
  return list[list.length - 1]!;
}

export function dealDirection(input: DealInput): Cards {
  const r = rng(input.seed);
  const a = allowed(input);
  const recent = input.history.slice(0, 5);
  for (let attempt = 0; attempt < 12; attempt++) {
    const cards: Cards = {
      hero: pick(a.hero, recent.map((h) => h.hero as (typeof HERO_CARDS)[number]), r),
      palette: pick(a.palette, recent.map((h) => h.palette as (typeof PALETTE_CARDS)[number]), r),
      type: pick(a.type, recent.map((h) => h.type), r),
      mask: pick(a.mask, recent.map((h) => h.mask), r),
      motif: pick(a.motif, recent.map((h) => h.motif as (typeof MOTIF_CARDS)[number]), r),
      density: pick(a.density, recent.map((h) => h.density), r),
      motion: pick(a.motion, recent.map((h) => h.motion), r),
      layout: pick(a.layout, recent.map((h) => h.layout as (typeof LAYOUT_CARDS)[number]), r),
    };
    // Coherence: poster heroes want bold type; editorial heroes want serifs; circle masks need portraits.
    if (cards.hero === "poster" && /serif/.test(cards.type) && r() < 0.7) continue;
    if (cards.hero === "editorial" && !/serif|humanist/.test(cards.type) && r() < 0.6) continue;
    // Never the same hero + palette + type as the previous design.
    const prev = recent[0];
    if (prev && prev.hero === cards.hero && prev.palette === cards.palette && prev.type === cards.type) continue;
    return cards;
  }
  return {
    hero: a.hero[0]!, palette: a.palette[0]!, type: a.type[0]!, mask: a.mask[0]!, motif: a.motif[0]!,
    density: "balanced", motion: a.motion[0]!, layout: a.layout[0]!,
  };
}

/** The accent italic for a type card: none for serif display faces (they use their own italic). Seeded. */
export function accentFont(type: string, display: string, seed: number): FontName | undefined {
  const pool = (TYPE_CARDS[type]?.accent ?? []).filter((f) => f !== display);
  return pool.length ? pool[seed % pool.length] : undefined;
}

/** Plain-language description of each dealt card, inserted into prompts. */
export const CARD_TEXT: Record<string, string> = {
  "split-asym": "Text 5–7 columns, media 5–7 columns, media bleeding toward the edge and offset vertically.",
  "full-bleed": "Photo covers the hero edge to edge with a scrim; copy sits on the photo (layer → scrim image + inset overlay stack).",
  typographic: "An oversized display headline IS the hero; small supporting media or none.",
  editorial: "Magazine composition: large serif headline, narrow text column, one tall image, hairline rules.",
  poster: "Colour-blocked, huge display-xl type bleeding wide, graphic shapes, a marquee.",
  collage: "2–4 images of mixed ratios arranged around the headline using a layer recipe.",
  "centered-stage": "Centred monumental headline over a wide media stage that follows below it.",
  "light-crisp": "Cool off-white bg, deep ink, one saturated accent.",
  "light-warm": "Warm off-white (NOT beige+terracotta), deep warm ink, a confident accent.",
  tonal: "Whole palette from one hue family, light to deep; accent is the most saturated step.",
  "color-block": "Large panels of two brand colours alternate with neutral; bold.",
  "dark-anchor": "Light page with 2–3 deep brand-tinted dark anchor sections.",
  "dark-first": "Deep brand-tinted dark is the main surface; light sections are relief.",
  "monochrome-accent": "Near-black and off-white with a single vivid accent used sparingly.",
  sunlit: "Soft pastel surfaces with one deep ink and one strong accent.",
  "watermark-type": "Signature motif: a giant outline/low-contrast word behind 1–2 sections.",
  "oversized-numerals": "Signature motif: big display numerals for real numbers, steps, years.",
  "hairline-rules": "Signature motif: a system of 1px rules (dividers) structuring editorial columns.",
  "dot-grid": "Signature motif: dot-grid shapes behind images, at edges.",
  "brand-shape": "Signature motif: one brand-derived shape (arch/circle/ring) repeated at different scales.",
  "circular-badge": "Signature motif: a circular seal badge with a TRUE short fact, on image corners.",
  grain: "Signature motif: subtle grain texture on colour panels.",
  "color-blocks": "Signature motif: solid colour panels (accent/dark tiles) breaking the grid.",
  none: "No decorative motif — type, photography and space only.",
  "offset-columns": "Recurring structure: content columns shift between left and right offsets section to section.",
  bento: "Recurring structure: key sections use bento grids with varied tiles.",
  "editorial-grid": "Recurring structure: narrow text columns, hairlines, side labels, large pull quotes.",
  "edge-bleed": "Recurring structure: images and colour blocks repeatedly bleed off one page edge.",
  "stacked-panels": "Recurring structure: rounded panels (cards with surfaces) stack with small gaps, alternating surfaces.",
  "centered-axis": "Recurring structure: a strong central axis with symmetric moments, broken by one asymmetric section per page.",
};

export function describeCards(c: Cards): string {
  const t = TYPE_CARDS[c.type];
  return [
    `- Hero archetype: ${c.hero} — ${CARD_TEXT[c.hero] ?? ""}`,
    `- Palette strategy: ${c.palette} — ${CARD_TEXT[c.palette] ?? ""}`,
    `- Type pairing family: ${c.type} — display from [${t?.display.join(", ")}], body from [${t?.body.join(", ")}]`,
    `- Mask family: ${c.mask}`,
    `- Signature motif: ${c.motif} — ${CARD_TEXT[c.motif] ?? ""}`,
    `- Density: ${c.density}`,
    `- Motion personality: ${c.motion}`,
    `- Layout signature: ${c.layout} — ${CARD_TEXT[c.layout] ?? ""}`,
  ].join("\n");
}
