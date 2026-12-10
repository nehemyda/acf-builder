/**
 * Lean "wire" schemas sent to Gemini. Its schema compiler rejects bounded numbers,
 * long enums, array limits and patterns ("too many states"), so the wire schema keeps
 * only short enums; the strict Zod schema in @acfb/design-spec is enforced after
 * generation (normalizeComposed + repairToSchema). docs/08 §3.
 */
import { z } from "zod";
import { ASPECTS, MOTIONS, NODE_TYPES, PLACES, RADII, SHIFTS, SPACE, SURFACES, TEXT_SIZES, TONES, WIDTHS } from "@acfb/design-spec";

export const WireNode = z.object({
  id: z.string(),
  parent: z.string().nullable(),
  type: z.enum(NODE_TYPES),
  text: z.string().optional(),
  items: z.array(z.string()).optional(),
  url: z.string().optional(),
  img: z.string().optional().describe("image: stock photo search (3-6 words) or a client photo id"),
  alt: z.string().optional(),
  icon: z.string().optional(),
  variant: z.string().optional(),
  size: z.enum(TEXT_SIZES).optional(),
  tone: z.enum(TONES).optional(),
  font: z.enum(["display", "body"]).optional(),
  weight: z.enum(["light", "regular", "medium", "bold"]).optional(),
  italic: z.boolean().optional(),
  align: z.enum(["start", "center", "end"]).optional(),
  surface: z.enum(SURFACES).optional(),
  pad: z.enum(SPACE).optional(),
  gap: z.enum(SPACE).optional(),
  radius: z.enum(RADII).optional(),
  shadow: z.enum(["none", "soft", "lift"]).optional(),
  outline: z.boolean().optional(),
  width: z.enum(WIDTHS).optional(),
  aspect: z.enum(ASPECTS).optional(),
  justify: z.enum(["start", "center", "end", "between"]).optional(),
  cols: z.number().optional(),
  span: z.number().optional(),
  start: z.number().optional(),
  rowSpan: z.number().optional(),
  shift: z.enum(SHIFTS).optional(),
  place: z.enum(PLACES).optional(),
  hide: z.enum(["mobile", "desktop"]).optional(),
  motion: z.enum(MOTIONS).optional(),
});
export type WireNode = z.infer<typeof WireNode>;

export const WireSection = z.object({
  name: z.string(),
  container: z.enum(["contained", "wide", "full"]),
  pad: z.enum(SPACE),
  nodes: z.array(WireNode),
});
export type WireSection = z.infer<typeof WireSection>;

/** Output instructions for free-form JSON section calls (Session.json). */
export const OUTPUT_FORMAT = `## Output
Return ONLY a JSON object, no prose: {"name": string, "container": "contained"|"wide"|"full", "pad": "none"|"xs"|"sm"|"md"|"lg"|"xl", "nodes": [ … ]}.
Each node: {"id": "n1", "parent": null|"nX", "type": …} plus ONLY the fields that node needs (see the node vocabulary).
Leave out every field you don't need — defaults are good. Never set "hide" unless a node must disappear on that viewport.
Images: "img" (client photo id or stock search) and "alt". Write all copy in full.`;

/** Lenient parse of a free-form section: keeps valid nodes, drops junk; strict checks come later. */
export function parseWire(raw: unknown): WireSection {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const nodes = (Array.isArray(o.nodes) ? o.nodes : [])
    .map((n) => {
      const r = WireNode.safeParse(n);
      if (r.success) return r.data;
      // Drop only the invalid fields, keep the node.
      const copy = { ...(n as Record<string, unknown>) };
      for (const issue of r.error.issues) if (issue.path[0] !== undefined) delete copy[String(issue.path[0])];
      const again = WireNode.safeParse(copy);
      return again.success ? again.data : null;
    })
    .filter((n): n is WireNode => n !== null);
  const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
  return {
    name: typeof o.name === "string" ? o.name : "Designed section",
    container: pick(o.container, ["contained", "wide", "full"] as const, "contained"),
    pad: pick(o.pad, ["none", "xs", "sm", "md", "lg", "xl"] as const, "lg"),
    nodes,
  };
}
