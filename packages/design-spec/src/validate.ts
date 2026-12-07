import { DesignSpec, type DesignSpec as Spec, type Tokens } from "./schema";

/* ---------- Color / WCAG ---------- */

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex([r, g, b]: [number, number, number]) {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}
/** Moves `fg` toward black or white until it reaches `min` contrast on `bg`. */
function fixContrast(fg: string, bg: string, min: number): string {
  if (contrast(fg, bg) >= min) return fg;
  const towardBlack = luminance(bg) > 0.4;
  let c = rgb(fg);
  for (let i = 0; i < 20 && contrast(toHex(c), bg) < min; i++) {
    c = c.map((v) => (towardBlack ? v * 0.85 : v + (255 - v) * 0.2)) as [number, number, number];
  }
  const out = toHex(c);
  return contrast(out, bg) >= min ? out : towardBlack ? "#111111" : "#ffffff";
}

/** `bg` with `fg` laid over it at `alpha` (sRGB approximation of the oklab mix, kept with a margin). */
function tinted(fg: string, bg: string, alpha: number) {
  const [f, b] = [rgb(fg), rgb(bg)];
  return toHex([0, 1, 2].map((i) => f[i]! * alpha + b[i]! * (1 - alpha)) as [number, number, number]);
}
/** Strongest filled accent tint in the class map (shape.circle `/15`). */
const OWN_TINT = 0.15;
function readsOnOwnTint(fg: string, bg: string, min = 4.5) {
  return contrast(fg, bg) >= min && contrast(fg, tinted(fg, bg, OWN_TINT)) >= min + 0.1;
}
/** Like fixContrast, but also readable over `bg` tinted with `fg` itself (decorative shapes behind labels). */
function fixOnOwnTint(fg: string, bg: string, min = 4.5): string {
  let c = fixContrast(fg, bg, min);
  for (let i = 0; i < 8 && !readsOnOwnTint(c, bg, min); i++) c = fixContrast(c, tinted(c, bg, OWN_TINT), min + 0.1 + i * 0.1);
  return c;
}

export interface SpecIssue {
  level: "error" | "warning";
  path: string;
  message: string;
}

/** Auto-fixes token contrast to WCAG AA (4.5:1 text, 3:1 large/UI). */
export function fixTokenContrast(tokens: Tokens): { tokens: Tokens; fixes: SpecIssue[] } {
  const c = { ...tokens.colors };
  const fixes: SpecIssue[] = [];
  type Req = Exclude<keyof typeof c, "dark" | "onDark" | "accentOnDark" | "button" | "onButton">;
  const pairs: [Req, Req, number][] = [
    ["text", "background", 4.5],
    ["text", "surface", 4.5],
    ["textMuted", "background", 4.5],
    ["textMuted", "surface", 4.5],
    // The primary color is also used for small text (eyebrows, links, stat numbers),
    // so it needs full AA text contrast on both page backgrounds (QA found 3:1 was not enough).
    // Adjust it first, then pick button text for the final primary.
    ["primary", "background", 4.5],
    ["primary", "surface", 4.5],
    ["primaryContrast", "primary", 4.5],
  ];
  for (const [fg, bg, min] of pairs) {
    const before = c[fg];
    // Button text: pick black or white, whichever reads better.
    if (fg === "primaryContrast" && contrast(c[fg], c[bg]) < min) {
      c[fg] = contrast("#ffffff", c[bg]) >= contrast("#111111", c[bg]) ? "#ffffff" : "#111111";
    } else {
      c[fg] = fixContrast(c[fg], c[bg], min);
    }
    if (c[fg] !== before) fixes.push({ level: "warning", path: `tokens.colors.${fg}`, message: `Adjusted ${fg} ${before} → ${c[fg]} for contrast on ${bg}` });
  }
  // Primary labels can also sit on a primary-tinted shape (circle at 15%) on light sections.
  for (const bg of ["background", "surface"] as const) {
    const before = c.primary;
    if (readsOnOwnTint(before, c[bg])) continue;
    c.primary = fixOnOwnTint(before, c[bg]);
    fixes.push({ level: "warning", path: "tokens.colors.primary", message: `Adjusted primary ${before} → ${c.primary} for contrast on accent shapes` });
    if (contrast(c.primaryContrast, c.primary) < 4.5) {
      c.primaryContrast = contrast("#ffffff", c.primary) >= contrast("#111111", c.primary) ? "#ffffff" : "#111111";
    }
  }
  // "tint" panels are primary mixed 8% into the background (sections/tokens.ts --c-tint); with a very
  // dark primary they get dark enough to sink muted text (QA: 4.26:1). Approximate the oklab mix in
  // sRGB and keep a small margin.
  {
    const [p, b] = [rgb(c.primary), rgb(c.background)];
    const tint = toHex([0, 1, 2].map((i) => Math.round(p[i]! * 0.08 + b[i]! * 0.92)) as [number, number, number]);
    for (const fg of ["text", "textMuted"] as const) {
      const before = c[fg];
      if (contrast(before, tint) < 4.7) {
        c[fg] = fixContrast(before, tint, 4.7);
        fixes.push({ level: "warning", path: `tokens.colors.${fg}`, message: `Adjusted ${fg} ${before} → ${c[fg]} for contrast on tint panels` });
      }
    }
  }
  // Separate button fill: its label must read at 4.5:1 (black or white, whichever reads better).
  if (c.button) {
    const on = c.onButton ?? c.primaryContrast;
    c.onButton = contrast(on, c.button) >= 4.5 ? on : contrast("#ffffff", c.button) >= contrast("#111111", c.button) ? "#ffffff" : "#111111";
  } else {
    delete c.onButton;
  }
  // v2 anchor surface: its text must read at 4.5:1 (light or dark, whichever the AI picked).
  if (c.dark) {
    const before = c.onDark;
    const on = c.onDark ?? c.background;
    c.onDark = contrast(on, c.dark) >= 4.5 ? on : fixContrast(on, c.dark, 4.5);
    if (before && c.onDark !== before) fixes.push({ level: "warning", path: "tokens.colors.onDark", message: `Adjusted onDark ${before} → ${c.onDark} for contrast on dark` });
    // A light button colour (e.g. yellow) usually IS the accent on dark panels.
    // Accent text also sits on accent-tinted shapes (circle = accent at 15%, sections composed-classes),
    // so it must read on dark AND on dark + its own 15% tint (QA: 4.08:1 on a circle).
    c.accentOnDark = c.button && readsOnOwnTint(c.button, c.dark) ? c.button : fixOnOwnTint(c.primary, c.dark);
  } else {
    delete c.accentOnDark;
  }
  return { tokens: { ...tokens, colors: c }, fixes };
}

/* ---------- Spec rules ---------- */

const NEEDS = /\[\[NEEDS CONTENT:[^\]]*\]\]/g;

function walk(v: unknown, path: string, fn: (s: string, p: string) => void) {
  if (typeof v === "string") fn(v, path);
  else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, fn));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k, fn);
}

function isUrlOk(url: string, slugs: Set<string>) {
  if (/^https?:\/\/[^/\s]+/.test(url) || /^tel:\+?[\d\s().-]{7,}$/.test(url) || /^mailto:[^\s@]+@[^\s@]+$/.test(url)) return true;
  if (url === "/" || url === "#") return true;
  const m = url.match(/^\/([a-z0-9-]+)\/?(#.*)?$/);
  return Boolean(m && slugs.has(m[1]!));
}

export interface ValidationResult {
  ok: boolean;
  spec?: Spec;
  issues: SpecIssue[];
}

/**
 * Parses + validates a candidate spec (from AI or editing).
 * Schema errors → ok:false. Rule problems → warnings (or errors for broken structure).
 * Contrast is auto-fixed.
 */
export function validateSpec(input: unknown): ValidationResult {
  const parsed = DesignSpec.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 30).map((i) => ({ level: "error", path: i.path.join("."), message: i.message })),
    };
  }
  const spec = parsed.data as Spec;
  const issues: SpecIssue[] = [];

  const { tokens, fixes } = fixTokenContrast(spec.tokens);
  spec.tokens = tokens;
  issues.push(...fixes);

  const slugs = new Set(spec.pages.map((p) => p.slug));
  if (!slugs.has("home")) issues.push({ level: "error", path: "pages", message: "A page with slug \"home\" is required" });
  if (slugs.size !== spec.pages.length) issues.push({ level: "error", path: "pages", message: "Duplicate page slugs" });

  const ids = new Set<string>();
  for (const [pi, page] of spec.pages.entries()) {
    const min = page.slug === "home" ? 4 : 2;
    if (page.sections.length < min) issues.push({ level: "warning", path: `pages[${pi}]`, message: `"${page.title}" has only ${page.sections.length} sections` });
    for (const s of page.sections) {
      if (ids.has(s.id)) issues.push({ level: "error", path: `pages[${pi}].${s.id}`, message: `Duplicate section id ${s.id}` });
      ids.add(s.id);
    }
    // Back-to-back identical section types look repetitive.
    page.sections.forEach((s, i) => {
      // Designed (composed) sections each have their own layout; the critic checks their rhythm visually.
      if (i > 0 && s.type !== "composed" && page.sections[i - 1]!.type === s.type) {
        issues.push({ level: "warning", path: `pages[${pi}].${s.id}`, message: `Two "${s.type}" sections in a row on ${page.title}` });
      }
    });
  }

  walk(spec, "", (s, p) => {
    if (/(\.url|\.link|bookingUrl)$/.test(p) && !isUrlOk(s, slugs)) {
      issues.push({ level: "warning", path: p, message: `Link "${s}" does not point to a page in this site` });
    }
    for (const m of s.match(NEEDS) ?? []) issues.push({ level: "warning", path: p, message: m.slice(2, -2) });
  });

  return { ok: !issues.some((i) => i.level === "error"), spec, issues };
}

/** Lists "[[NEEDS CONTENT: …]]" placeholders for the Admin. */
export function needsContent(spec: Spec): SpecIssue[] {
  const out: SpecIssue[] = [];
  walk(spec, "", (s, p) => {
    for (const m of s.match(NEEDS) ?? []) out.push({ level: "warning", path: p, message: m.slice(2, -2) });
  });
  return out;
}
