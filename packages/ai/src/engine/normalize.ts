/**
 * Wire output (what Gemini returns) → strict ComposedFields, plus structural checks.
 * Fixes ids, numbers, icons and images deterministically; the strict Zod schema
 * and checkComposed() decide whether the section is usable.
 */
import { ComposedFields, ICONS, checkComposed, type ComposedNode, type NodeIssue, type SECTION_ROLES } from "@acfb/design-spec";
import type { ComposedFields as ComposedFieldsT } from "@acfb/design-spec";
import { repairToSchema } from "../gemini";
import type { WireNode, WireSection } from "./wire";

const clampInt = (v: number | undefined, lo: number, hi: number) =>
  v === undefined || !Number.isFinite(v) ? undefined : Math.min(hi, Math.max(lo, Math.round(v)));

/** Strips ‹placeholder› marks the model may copy from exemplars. */
const unplaceholder = (s: string | undefined) => (s && /‹[^›]*›/.test(s) ? s.replace(/‹([^›]*)›/g, "[[NEEDS CONTENT: $1]]") : s);

export interface NormalizeResult {
  ok: boolean;
  fields?: ComposedFields;
  issues: NodeIssue[];
}

export function normalizeComposed(
  wire: WireSection,
  role: (typeof SECTION_ROLES)[number],
  photoIds: Set<string>,
): NormalizeResult {
  // 1. Ids: map whatever the model used to n1..nN, keep parent links; drop exact duplicates.
  const idMap = new Map<string, string>();
  const seen = new Set<string>();
  const nodes: WireNode[] = [];
  for (const n of wire.nodes ?? []) {
    if (!n || typeof n !== "object" || !n.type) continue;
    const key = String(n.id ?? "");
    if (seen.has(key)) continue; // duplicate id: keep the first
    seen.add(key);
    idMap.set(key, `n${idMap.size + 1}`);
    nodes.push(n);
  }

  const out: ComposedNode[] = [];
  for (const n of nodes) {
    const id = idMap.get(String(n.id))!;
    const parent = n.parent === null || n.parent === undefined || n.parent === "" ? null : idMap.get(String(n.parent)) ?? "__missing";
    const icon = n.icon && (ICONS as readonly string[]).includes(n.icon) ? (n.icon as ComposedNode["icon"]) : n.icon ? "check" : undefined;
    let image: ComposedNode["image"];
    if (n.type === "image") {
      const src = (n.img ?? "").trim();
      // An id-looking value that isn't one of the client's photos was invented: search stock by the alt text instead.
      const looksLikeId = /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(src) || /^[a-z0-9_-]{20,}$/i.test(src);
      const alt = (n.alt ?? (looksLikeId ? "" : src) ?? "Photo").slice(0, 140) || "Photo";
      image = photoIds.has(src) ? { assetId: src, alt } : { query: (looksLikeId ? alt : src || alt).slice(0, 80), alt };
    }
    const node: Record<string, unknown> = {
      id,
      parent: parent === "__missing" ? null : parent,
      type: n.type,
      text: unplaceholder(n.text),
      items: n.items?.map((x) => unplaceholder(x) ?? "").filter(Boolean),
      url: n.url,
      image,
      icon,
      variant: n.variant,
      size: n.size,
      tone: n.tone,
      font: n.font,
      weight: n.weight,
      italic: n.italic,
      align: n.align,
      surface: n.surface,
      pad: n.pad,
      gap: n.gap,
      radius: n.radius,
      shadow: n.shadow,
      outline: n.outline || undefined,
      width: n.width,
      aspect: n.aspect,
      justify: n.justify,
      cols: clampInt(n.cols, 1, 6),
      span: clampInt(n.span, 1, 12),
      start: clampInt(n.start, 1, 12),
      rowSpan: clampInt(n.rowSpan, 1, 3),
      shift: n.shift,
      place: n.place,
      hide: n.hide,
      motion: n.motion,
    };
    // Display-size headings never sit in a narrow measure (they wrap one word per line).
    if (n.type === "heading" && (n.size === "display" || n.size === "display-xl") && (n.width === "narrow" || n.width === "small")) delete node.width;
    // A 12-column grid's 12-wide setting means "default" for cols — the model sometimes writes cols:12.
    if (n.type === "grid" && (n.cols ?? 0) > 6) delete node.cols;
    for (const k of Object.keys(node)) if (node[k] === undefined || node[k] === null && k !== "parent") delete node[k];
    out.push(node as ComposedNode);
  }

  // Parents must precede children: re-emit in tree order (depth-first from root), dropping cycles.
  const kids = new Map<string | null, ComposedNode[]>();
  for (const n of out) {
    const p = n.parent && out.some((x) => x.id === n.parent) ? n.parent : null;
    n.parent = p;
    kids.set(p, [...(kids.get(p) ?? []), n]);
  }
  const ordered: ComposedNode[] = [];
  const visit = (pid: string | null, depth: number) => {
    if (depth > 8) return;
    for (const k of kids.get(pid) ?? []) {
      ordered.push(k);
      visit(k.id, depth + 1);
    }
  };
  visit(null, 0);
  out.length = 0;
  out.push(...ordered);

  const candidate = {
    name: (wire.name || "Designed section").slice(0, 60),
    role,
    container: wire.container ?? "contained",
    pad: wire.pad ?? "lg",
    nodes: out.slice(0, 48),
  };
  const parsed = repairToSchema(ComposedFields, candidate);
  if (!parsed.success) return { ok: false, issues: parsed.issues.slice(0, 8).map((m) => ({ level: "error" as const, message: m })) };
  const fields = parsed.data;
  // Orphans whose parent was missing were attached to root above; flag them.
  const issues = checkComposed(fields);
  if (nodes.some((n) => n.parent && !idMap.has(String(n.parent)))) issues.push({ level: "warning", message: "Some nodes referenced unknown parents and were moved to the section root" });
  return { ok: !issues.some((i) => i.level === "error"), fields, issues };
}

/** Strict ComposedFields → the wire format Gemini edits (images as img/alt strings). */
export function toWire(f: ComposedFieldsT): WireSection {
  return {
    name: f.name,
    container: f.container,
    pad: f.pad,
    nodes: f.nodes.map((n) => {
      const { image, ...rest } = n;
      return { ...rest, ...(image ? { img: image.assetId ?? image.query ?? "", alt: image.alt } : {}) } as WireNode;
    }),
  };
}
