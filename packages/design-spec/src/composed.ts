/**
 * Design Engine v2 — "composed" sections.
 *
 * Gemini designs a section as a FLAT list of nodes that reference their parent by id
 * (no recursion: Gemini's schema compiler rejects deep/recursive schemas, and flat
 * lists generate more reliably — docs/08-ai-design-research.md §3).
 * The renderer (packages/sections/src/composed.tsx + wordpress/starter-theme/inc/composed.php)
 * rebuilds the tree. Every value is a design token or enum — never raw CSS.
 */
import { z } from "zod";
import { ICONS, ImageRef } from "./schema-base";

export const NODE_TYPES = [
  // containers
  "stack", "row", "grid", "layer",
  // content
  "heading", "text", "label", "button", "image", "icon", "badge", "quote", "list", "rating", "divider",
  // decoration
  "shape", "watermark", "marquee",
] as const;
export type NodeType = (typeof NODE_TYPES)[number];
export const CONTAINER_TYPES = ["stack", "row", "grid", "layer"] as const satisfies readonly NodeType[];
export const isContainer = (t: NodeType) => (CONTAINER_TYPES as readonly string[]).includes(t);

export const TEXT_SIZES = ["display-xl", "display", "h1", "h2", "h3", "lead", "body", "small", "label"] as const;
export const TONES = ["ink", "muted", "accent"] as const;
export const SURFACES = ["none", "bg", "surface", "tint", "accent", "dark", "overlay"] as const;
export const SPACE = ["none", "xs", "sm", "md", "lg", "xl"] as const;
export const RADII = ["none", "mask", "soft", "pill", "circle"] as const;
export const ASPECTS = ["auto", "square", "portrait", "tall", "landscape", "wide", "cinema"] as const;
export const WIDTHS = ["auto", "small", "narrow", "prose", "full"] as const;
export const SHIFTS = ["none", "down-sm", "down-md", "down-lg", "up-sm", "up-md"] as const;
/** Positions inside a "layer" (knowledge/10-layer-recipes.md). The first child without a place is the base. */
export const PLACES = [
  "top-left", "top-right", "bottom-left", "bottom-right", "center",
  "left-overhang", "right-overhang", "bottom-overhang", "top-overhang", "behind", "inset", "inset-middle", "offset",
] as const;
export const MOTIONS = ["none", "fade", "rise", "slide-left", "slide-right", "mask-lines", "clip-reveal", "scale-in", "count-up", "parallax-soft"] as const;
export const CONTAINER_KINDS = ["contained", "wide", "full"] as const;
export const SECTION_ROLES = ["hero", "intro", "proof", "offer", "story", "people", "gallery", "process", "reassurance", "action", "contact", "other"] as const;

/** Allowed values of the free-form `variant` field per node type (validated, repaired to the first). */
export const NODE_VARIANTS: Partial<Record<NodeType, readonly string[]>> = {
  button: ["primary", "secondary", "link"],
  badge: ["pill", "circle", "seal", "tag"],
  shape: ["dot-grid", "line-grid", "circle", "ring", "arch", "bar", "grain", "frame"],
  label: ["plain", "rule"],
  divider: ["line", "short"],
  list: ["check", "dot", "number", "plain"],
  quote: ["large", "card"],
  marquee: ["text", "outline"],
  icon: ["plain", "boxed"],
  watermark: ["solid", "outline"],
  image: ["plain", "scrim", "scrim-side"],
};

/**
 * One node. Every field except id/parent/type is optional; the renderer
 * applies sensible defaults per type. Field names are CSS-like on purpose
 * (LLMs place CSS-style layouts far more accurately — LayoutGPT, 55%→81%).
 */
export const ComposedNode = z.object({
  id: z.string().regex(/^n\d{1,3}$/).describe('Unique id: "n1", "n2", …'),
  parent: z.string().nullable().describe('Id of the container this node sits in, or null for the section root. Parents must appear before their children.'),
  type: z.enum(NODE_TYPES),

  // ---- content
  text: z.string().max(400).optional().describe("heading/text/label/button/badge/quote/watermark text; rating: 1-5. In a heading, *a phrase in asterisks* is set in the accent italic (two-tone headline). image: an optional caption under the photo"),
  items: z.array(z.string().max(90)).max(10).optional().describe("list bullets, marquee items, quote [name, source], badge tag [caption]"),
  url: z.string().max(300).optional().describe('button/link target: "/", "/<page-slug>", tel:, mailto:, https://'),
  image: ImageRef.optional(),
  icon: z.enum(ICONS).optional(),
  variant: z.string().max(20).optional().describe(
    "image: plain|scrim|scrim-side · label: plain|rule · watermark: solid|outline · button: primary|secondary|link · badge: pill|circle|seal|tag · shape: dot-grid|line-grid|circle|ring|arch|bar|grain|frame · divider: line|short · list: check|dot|number|plain · quote: large|card · marquee: text|outline · icon: plain|boxed",
  ),

  // ---- typography
  size: z.enum(TEXT_SIZES).optional(),
  tone: z.enum(TONES).optional(),
  font: z.enum(["display", "body"]).optional(),
  weight: z.enum(["light", "regular", "medium", "bold"]).optional(),
  italic: z.boolean().optional(),
  align: z.enum(["start", "center", "end"]).optional().describe("text alignment; for containers also cross-axis alignment"),

  // ---- box
  surface: z.enum(SURFACES).optional(),
  pad: z.enum(SPACE).optional(),
  gap: z.enum(SPACE).optional(),
  radius: z.enum(RADII).optional().describe('"mask" = the site\'s mask family (arch, pill, corner…)'),
  shadow: z.enum(["none", "soft", "lift"]).optional(),
  outline: z.boolean().optional().describe("thin 1px border (cards, panels)"),
  width: z.enum(WIDTHS).optional(),
  aspect: z.enum(ASPECTS).optional(),
  justify: z.enum(["start", "center", "end", "between"]).optional(),

  // ---- grid placement (desktop; everything stacks to one column below 768px)
  cols: z.number().int().min(1).max(6).optional().describe("grid only: N equal columns for its children (omit to use the 12-column span system)"),
  span: z.number().int().min(1).max(12).optional().describe("child of a 12-column grid: columns to span"),
  start: z.number().int().min(1).max(12).optional().describe("child of a 12-column grid: starting column (for offsets)"),
  rowSpan: z.number().int().min(1).max(3).optional(),
  shift: z.enum(SHIFTS).optional().describe("vertical offset on desktop, for staggered compositions"),

  // ---- layering (child of a layer)
  place: z.enum(PLACES).optional(),

  // ---- behaviour
  hide: z.enum(["mobile", "desktop"]).optional(),
  motion: z.enum(MOTIONS).optional(),
});
export type ComposedNode = z.infer<typeof ComposedNode>;

export const ComposedFields = z.object({
  name: z.string().min(1).max(60).describe("Short admin label, e.g. \"Hero — editorial portrait\""),
  role: z.enum(SECTION_ROLES),
  container: z.enum(CONTAINER_KINDS),
  pad: z.enum(SPACE).describe("vertical section padding"),
  nodes: z.array(ComposedNode).min(1).max(48),
});
export type ComposedFields = z.infer<typeof ComposedFields>;

/* ---------- Structural rules (Gemini can't enforce these; we check after generation) ---------- */

export interface NodeIssue {
  level: "error" | "warning";
  node?: string;
  message: string;
}

const TEXT_TYPES: NodeType[] = ["heading", "text", "label", "button", "badge", "quote", "watermark"];

/** Validates (and lightly repairs, in place) a composed section's node list. */
export function checkComposed(f: ComposedFields): NodeIssue[] {
  const issues: NodeIssue[] = [];
  const byId = new Map<string, ComposedNode>();
  const depth = new Map<string, number>();

  for (const n of f.nodes) {
    if (byId.has(n.id)) {
      issues.push({ level: "error", node: n.id, message: `Duplicate node id ${n.id}` });
      continue;
    }
    if (n.parent !== null) {
      const p = byId.get(n.parent);
      if (!p) issues.push({ level: "error", node: n.id, message: `Parent ${n.parent} missing or after its child` });
      else if (!isContainer(p.type)) issues.push({ level: "error", node: n.id, message: `Parent ${n.parent} is a ${p.type}, not a container` });
      else {
        const d = (depth.get(p.id) ?? 1) + 1;
        depth.set(n.id, d);
        if (d > 6) issues.push({ level: "error", node: n.id, message: "Nesting deeper than 6 levels" });
        if (n.place && p.type !== "layer") {
          issues.push({ level: "warning", node: n.id, message: `"place" only works inside a layer — removed` });
          delete n.place;
        }
        if ((n.span || n.start) && (p.type !== "grid" || p.cols)) {
          delete n.span;
          delete n.start;
        }
      }
    } else depth.set(n.id, 1);
    if (n.place && n.parent === null) delete n.place;

    // per-type requirements
    if (TEXT_TYPES.includes(n.type) && !n.text?.trim()) issues.push({ level: "error", node: n.id, message: `${n.type} ${n.id} has no text` });
    if (n.type === "button" && !n.url) issues.push({ level: "error", node: n.id, message: `Button ${n.id} has no link` });
    if (n.type === "image" && !n.image) issues.push({ level: "error", node: n.id, message: `Image ${n.id} has no image` });
    if ((n.type === "list" || n.type === "marquee") && !n.items?.length) issues.push({ level: "error", node: n.id, message: `${n.type} ${n.id} has no items` });
    if (n.type === "icon" && !n.icon) n.icon = "check";
    const allowed = NODE_VARIANTS[n.type];
    if (n.variant && (!allowed || !allowed.includes(n.variant))) {
      if (allowed) n.variant = allowed[0];
      else delete n.variant;
    }
    if (n.type === "rating") {
      const r = Math.round(Number(n.text));
      n.text = String(Number.isFinite(r) ? Math.min(5, Math.max(1, r)) : 5);
    }
    if (n.motion === "count-up" && !/\d/.test(n.text ?? "")) n.motion = "rise";
    byId.set(n.id, n);
  }

  // An "auto" image fills its cell, so something else must give the cell a height (a layer base, a bento
  // row span, a 12-column row with text beside it). In an equal-column grid or a plain stack nothing does:
  // the image is 0px tall until it loads and the page jumps. Give it a fixed shape instead.
  for (const n of f.nodes) {
    if (n.type !== "image" || (n.aspect && n.aspect !== "auto")) continue;
    let p = n.parent ? byId.get(n.parent) : undefined;
    let sized = false;
    while (p) {
      if (p.type === "layer") { sized = true; break; }
      if (p.type === "grid") {
        sized = !p.cols || f.nodes.some((k) => k.parent === p!.id && k.rowSpan && k.rowSpan > 1);
        break;
      }
      p = p.parent ? byId.get(p.parent) : undefined;
    }
    if (!sized) n.aspect = "landscape";
  }

  // layers need an in-flow base child
  for (const n of f.nodes) {
    if (n.type !== "layer") continue;
    const kids = f.nodes.filter((k) => k.parent === n.id);
    if (kids.length && kids.every((k) => k.place)) {
      delete kids[0]!.place;
      issues.push({ level: "warning", node: n.id, message: `Layer ${n.id} had no base child; first child made the base` });
    }
    const placed = kids.filter((k) => k.place && k.place !== "behind" && k.place !== "offset").length;
    if (placed > 2) issues.push({ level: "warning", node: n.id, message: `Layer ${n.id} overlaps ${placed} elements (max 2 per recipe)` });
    for (const k of kids) {
      if (k.place && (k.type === "text" || k.type === "list")) {
        issues.push({ level: "warning", node: k.id, message: `Body text ${k.id} can't overlap; moved into flow` });
        delete k.place;
      }
    }
  }

  // budgets from the knowledge base
  const count = (pred: (n: ComposedNode) => boolean) => f.nodes.filter(pred).length;
  if (count((n) => n.type === "button" && (n.variant ?? "primary") === "primary") > 1) {
    issues.push({ level: "warning", message: "More than one primary button in a section" });
  }
  if (count((n) => n.type === "watermark") > 1) issues.push({ level: "warning", message: "More than one watermark" });
  if (count((n) => n.motion === "mask-lines") > 2) issues.push({ level: "warning", message: "mask-lines used on more than 2 headings" });
  if (count((n) => n.motion === "parallax-soft") > 2) issues.push({ level: "warning", message: "More than 2 parallax elements" });
  if (count((n) => n.size === "label") > 2) issues.push({ level: "warning", message: "More than 2 labels in one section" });
  if (count((n) => n.type === "heading") === 0) issues.push({ level: "warning", message: "Section has no heading" });
  return issues;
}

/** Places that put a text stack over the layer's (scrim) image base. */
export const INSET_PLACES = ["inset", "inset-middle"] as const;
export const isInsetPlace = (p: string | undefined) => p === "inset" || p === "inset-middle";
/** Image variants that darken the photo so text can sit on it. */
export const isScrim = (v: string | undefined) => v === "scrim" || v === "scrim-side";

/** Children of a node (or of the root when id is null), in list order. */
export function childrenOf(nodes: ComposedNode[], id: string | null): ComposedNode[] {
  return nodes.filter((n) => n.parent === id);
}
