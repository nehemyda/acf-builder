/**
 * Clone mode ("Keep my current website design"): the client's live site is the design reference.
 * The worker captures it (apps/worker/src/clone/capture.ts); here we turn its style into tokens and
 * describe the reference to the section designer. Content is always new, written from the CC form.
 */
import { FONT_META, type Direction, type FontName, type Tokens } from "@acfb/design-spec";
/** Same scale as packages/sections/src/tokens.ts RADIUS. */
const RADIUS = { none: "0px", sm: "4px", md: "10px", lg: "18px", full: "28px" } as const;

export interface SiteReference {
  url: string;
  colors: { background: string; text: string; heading?: string; primary?: string; accent?: string; dark?: string; surface?: string };
  fonts: { heading: string; body: string };
  headingWeight: number;
  upper: boolean;
  /** Median image corner radius (px). */
  imageRadius: number;
  buttonRadius: number;
  /** Median section top padding (px at 1440 wide). */
  sectionPad: number;
  pages: {
    slug: string;
    url: string;
    title: string;
    blocks: { index: number; png: Uint8Array; outline: string; bg: string; height: number }[];
  }[];
}

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};
const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
/** a·(1−t) + b·t */
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
};
const lin = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
export const luminance = (h: string) => {
  const [r, g, b] = rgb(h);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};
const ok = (h?: string): h is string => Boolean(h && HEX.test(h));

const SERIF_HINT = /serif|garamond|georgia|times|baskerville|playfair|lora|merriweather|caslon|bodoni|didot|cormorant|fraunces|libre/i;

/** The source font if we serve it, else the closest of our fonts by kind. */
function snapFont(name: string, role: "heading" | "body"): FontName {
  const exact = (Object.keys(FONT_META) as FontName[]).find((f) => f.toLowerCase() === name.toLowerCase());
  if (exact) return exact;
  const serif = SERIF_HINT.test(name) && !/sans/i.test(name);
  if (/round|comfortaa|fredoka|baloo|varela/i.test(name)) return (role === "heading" ? "Quicksand" : "Nunito") as FontName;
  if (role === "heading") return (serif ? "Playfair Display" : "Montserrat") as FontName;
  return (serif ? "Lora" : "Inter") as FontName;
}

function nearestRadius(px: number): Tokens["radius"] {
  const entries = Object.entries(RADIUS) as [Tokens["radius"], string][];
  let best = entries[0]![0];
  let d = Infinity;
  for (const [k, v] of entries) {
    const n = parseFloat(v);
    if (Math.abs(n - px) < d) {
      d = Math.abs(n - px);
      best = k;
    }
  }
  return best;
}

export function tokensFromReference(ref: SiteReference, fallback: Tokens): Tokens {
  const c = ref.colors;
  const background = ok(c.background) ? c.background : fallback.colors.background;
  // Body copy on many sites is a soft grey; our "text" token also drives navigation and labels (often
  // at reduced opacity), so use the darker of heading/paragraph colour and keep it strong (≥ 8:1).
  const light = luminance(background) > 0.4;
  const candidates = [c.heading, c.text].filter(ok).sort((a, b) => contrast(b, background) - contrast(a, background));
  let text = candidates[0] ?? (light ? "#1a1a1a" : "#f5f5f5");
  for (let i = 0; i < 8 && contrast(text, background) < 8; i++) text = mix(text, light ? "#000000" : "#ffffff", 0.3);
  // Buttons/links must stand out from the page: a captured colour too close to the background is unusable
  // (e.g. a white button on a white page), so fall back or darken until it reads (≥ 3:1).
  const usable = (h?: string): h is string => ok(h) && contrast(h, background) >= 3;
  // A light brand colour (yellow, mint…) can't be primary — primary is also used for text — but it can
  // stay the button fill with dark labels, which is often the site's signature.
  const lightButton = ok(c.primary) && !usable(c.primary) && contrast(c.primary, "#111111") >= 7 && luminance(c.primary) > 0.35 && contrast(c.primary, background) > 1.08 ? c.primary : undefined;
  let primary = usable(c.primary) ? c.primary : usable(c.dark) ? c.dark : fallback.colors.primary;
  for (let i = 0; i < 6 && contrast(primary, background) < 3; i++) primary = mix(primary, text, 0.25);
  const primaryContrast = contrast("#ffffff", primary) >= contrast("#111111", primary) ? "#ffffff" : "#111111";
  let textMuted = mix(text, background, 0.3);
  if (contrast(textMuted, background) < 4.5) textMuted = mix(text, background, 0.15);
  const dark = ok(c.dark) ? c.dark : luminance(primary) < 0.15 ? primary : mix(text, primary, 0.25);
  const weight = String(Math.min(800, Math.max(300, Math.round(ref.headingWeight / 100) * 100))) as NonNullable<Tokens["displayWeight"]>;
  const mask: Tokens["mask"] = ref.imageRadius <= 3 ? "sharp" : ref.imageRadius >= 300 ? "pill" : "soft";
  return {
    ...fallback,
    colors: {
      primary,
      primaryContrast,
      secondary: mix(primary, background, 0.82),
      accent: usable(c.accent) && c.accent !== primary ? c.accent : primary,
      background,
      surface: ok(c.surface) && c.surface !== background ? c.surface : mix(background, text, 0.04),
      text,
      textMuted,
      border: mix(background, text, 0.14),
      dark,
      onDark: contrast("#ffffff", dark) >= 4.5 ? "#ffffff" : background,
      ...(lightButton ? { button: lightButton, onButton: contrast(text, lightButton) >= 4.5 ? text : "#111111" } : {}),
    },
    fonts: { heading: snapFont(ref.fonts.heading, "heading"), body: snapFont(ref.fonts.body, "body") },
    radius: ref.imageRadius <= 3 ? "none" : nearestRadius(ref.imageRadius),
    spacing: ref.sectionPad < 64 ? "compact" : ref.sectionPad < 112 ? "comfortable" : "spacious",
    buttonStyle: ref.buttonRadius >= 18 ? "pill" : "solid",
    imageStyle: ref.imageRadius <= 3 ? "square" : "rounded",
    displayWeight: weight,
    displayCase: ref.upper ? "upper" : "none",
    mask,
    motion: "calm",
  };
}

/** The design direction record for a cloned site (shown in the admin like any direction). */
export function cloneDirection(ref: SiteReference, cards: Direction["cards"], seed: number, version: string): Direction {
  return {
    cards,
    concept: "Current website",
    subject: `Rebuild of the client's current site (${ref.url}) in its own style, with new copy.`.slice(0, 600),
    signature: "Keep the current site's layouts, colours and type; rewrite all content.",
    typeRationale: `Matched from the current site: ${ref.fonts.heading} / ${ref.fonts.body}.`.slice(0, 300),
    paletteRationale: "Colours measured from the current site.",
    rhythm: "Follows the current site's page structure section by section.",
    brokenConvention: "",
    knowledgeVersion: version,
    seed,
  };
}

/** Which of our four section backgrounds is closest to a captured block background. */
export function nearestBackground(bg: string, t: Tokens): "background" | "surface" | "primary" | "dark" {
  if (!ok(bg)) return "background";
  const opts: ["background" | "surface" | "primary" | "dark", string][] = [
    ["background", t.colors.background],
    ["surface", t.colors.surface],
    ["primary", t.colors.primary],
    ["dark", t.colors.dark ?? t.colors.text],
  ];
  const dist = (a: string, b: string) => {
    const x = rgb(a);
    const y = rgb(b);
    return (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2;
  };
  return opts.sort((a, b) => dist(bg, a[1]) - dist(bg, b[1]))[0]![0];
}
