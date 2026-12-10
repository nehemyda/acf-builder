/**
 * WordPress → Design Spec: keeps edits made by hand in WP admin.
 *
 * The platform re-imports the whole site from the Design Spec (agent edit, rebuild), which would
 * overwrite anything changed in WP admin. Before that, the worker exports the current ACF values
 * (theme tools/export.php) and calls mergeWpEdits():
 *
 *   base   = what WordPress held after the last import or sync: the import payload of the design
 *            last imported, or the WP export saved at the last sync (site_environments.wp_baseline)
 *   wp     = what WordPress holds now
 *   target = the design about to be built / edited (usually the same as base)
 *
 * A three-way merge: only values that differ between base and wp (= edited in WP admin) are
 * written into target. Everything else in target is left exactly as it is (including data ACF
 * can't hold, like image alt text). Values are compared after converting both sides back to spec
 * values (fromAcf), so ACF's formatting ("3" vs 3, "" vs missing, CRLF) never counts as an edit.
 *
 * Structure: sections are matched by section_id. Rows removed in WP are removed; rows added in WP
 * (no section_id) become new sections if they validate; WP's order wins. A managed page moved to
 * the trash is removed (except home). Composed sections merge their per-node content repeater.
 * New images picked in WP come back as assetId "wp:<attachmentId>" for the worker to import.
 */
import {
  SECTION_FIELDS,
  SECTION_SCHEMAS,
  Tokens,
  type ComposedFields,
  type DesignSpec,
  type ImageRef,
  type SectionType,
} from "@acfb/design-spec";
import { isImageRef, snake, toJson, type JsonSchema, type MediaMap } from "./fields";
import type { ImportPayload } from "./payload";

export interface WpPage {
  slug: string;
  status: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  rows: Record<string, unknown>[];
}

export interface WpExport {
  options: { acfb_design: unknown; acfb_header: unknown; acfb_footer: unknown };
  pages: WpPage[];
}

/** What WordPress held at the last import (its payload) or the last sync (its export). */
export type WpBaseline = WpExport | ImportPayload;

export interface SyncChange {
  /** page slug, "header", "footer" or "design" */
  scope: string;
  sectionId?: string;
  /** Short human description, e.g. "Hero: headline, button" */
  summary: string;
}

export interface MergeResult {
  spec: DesignSpec;
  changes: SyncChange[];
  warnings: string[];
  /** WP attachment ids picked in WP admin that the platform doesn't know yet (assetId "wp:<id>"). */
  newAttachments: number[];
}

const unwrap = (js: JsonSchema): JsonSchema => (js.anyOf ? (js.anyOf.find((x) => x.type !== "null") ?? js) : js);
const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Stable deep equality for JSON values (key order independent). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => a[k] !== undefined || b[k] !== undefined));
    return [...keys].every((k) => same(a[k], b[k]));
  }
  return false;
}

/* ---------- ACF value → spec value ---------- */

type AttToAsset = (attachmentId: number) => string;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" };

/**
 * Design text is plain text (the theme escapes it on output). WordPress may store it HTML-encoded:
 * saving in WP admin as a user without "unfiltered_html" runs kses, which turns "&" into "&amp;".
 * Decode so the same text never counts as an edit.
 */
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

function str(v: unknown): string {
  if (v === null || v === undefined || v === false) return "";
  return decodeEntities(String(v).replace(/\r\n?/g, "\n"));
}

function imageFrom(att: unknown, query: unknown, toAsset: AttToAsset): ImageRef | undefined {
  const id = Number(att) || 0;
  const q = str(query).trim();
  if (id > 0) return q ? { assetId: toAsset(id), query: q.slice(0, 80), alt: "" } : { assetId: toAsset(id), alt: "" };
  return q ? { query: q.slice(0, 80), alt: "" } : undefined;
}

/** Inverse of fields.ts toAcf(): ACF value (by field name) → spec value. */
export function fromAcf(value: unknown, raw: JsonSchema, toAsset: AttToAsset): unknown {
  const js = unwrap(raw);
  if (js.type === "object" && !isImageRef(js)) {
    if (!isObj(value)) return undefined;
    const out: Record<string, unknown> = {};
    for (const [prop, sub] of Object.entries(js.properties ?? {})) {
      const name = snake(prop);
      const v = isImageRef(sub) ? imageFrom(value[name], value[`${name}_query`], toAsset) : fromAcf(value[name], sub, toAsset);
      if (v !== undefined) out[prop] = v;
    }
    // An empty group (e.g. an optional button left blank) is the same as no value.
    return Object.keys(out).length ? out : undefined;
  }
  if (js.type === "array") {
    if (!Array.isArray(value)) return [];
    const items = unwrap(js.items ?? {});
    if (isImageRef(items)) return value.map((r) => (isObj(r) ? imageFrom(r.image, r.image_query, toAsset) : undefined)).filter(Boolean);
    if (items.type === "object") return value.map((r) => fromAcf(r, items, toAsset)).filter((x) => x !== undefined);
    return value.map((r) => fromAcf(isObj(r) ? r.value : r, items, toAsset)).filter((x) => x !== undefined && x !== "");
  }
  if (js.type === "boolean") return value === true || value === 1 || value === "1";
  if (js.type === "number" || js.type === "integer") {
    if (value === "" || value === null || value === undefined) return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  const s = str(value);
  return s === "" ? undefined : s;
}

/* ---------- three-way merge ---------- */

const isImageVal = (v: unknown) => isObj(v) && "alt" in v && ("assetId" in v || "query" in v);

/**
 * merge3(base, wp, target): if WP didn't change a value, keep target's; otherwise take WP's.
 * `changed` collects the top-level keys that came from WP.
 */
function merge3(b: unknown, w: unknown, t: unknown): unknown {
  if (same(b, w)) return t;
  if (isImageVal(w) || isImageVal(b)) {
    // An image is one value. Keep target's alt text when it's still the same picture.
    if (!isObj(w)) return undefined;
    const tImg = isObj(t) ? t : undefined;
    const keepAlt = tImg && ((w.assetId && w.assetId === tImg.assetId) || (!w.assetId && w.query === tImg.query));
    return { ...w, alt: keepAlt ? tImg.alt : "" };
  }
  if (isObj(w) && isObj(b)) {
    const out: Record<string, unknown> = isObj(t) ? { ...t } : {};
    for (const k of new Set([...Object.keys(b), ...Object.keys(w)])) {
      const r = merge3(b[k], w[k], isObj(t) ? t[k] : undefined);
      if (r === undefined) delete out[k];
      else out[k] = r;
    }
    return out;
  }
  if (Array.isArray(w)) {
    const bA = Array.isArray(b) ? b : [];
    const tA = Array.isArray(t) ? t : [];
    // Same length: item by item. Different length (rows added/removed in WP): WP's list, keeping
    // target's version of every row WP didn't touch at the same position.
    if (bA.length === w.length && tA.length === bA.length) return w.map((wi, i) => merge3(bA[i], wi, tA[i]));
    return w.map((wi, i) => (same(bA[i], wi) && tA[i] !== undefined ? tA[i] : merge3(bA[i], wi, undefined)));
  }
  return w;
}

function changedKeys(b: Record<string, unknown>, w: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(b), ...Object.keys(w)])].filter((k) => !same(b[k], w[k]));
}

const human = (k: string) => snake(k).replace(/_/g, " ");

/* ---------- composed sections (content repeater per node) ---------- */

type NodeContent = Record<string, { text?: string; items?: string; url?: string; image?: ImageRef }>;

function composedContentFromRow(row: Record<string, unknown>, toAsset: AttToAsset): NodeContent {
  const out: NodeContent = {};
  for (const r of Array.isArray(row.content) ? row.content : []) {
    if (!isObj(r) || typeof r.node !== "string") continue;
    out[r.node] = {
      text: str(r.text) || undefined,
      items: str(r.items).trim() || undefined,
      url: str(r.url).trim() || undefined,
      image: imageFrom(r.image, r.image_query, toAsset),
    };
  }
  return out;
}

function applyComposedContent(f: ComposedFields, merged: NodeContent): ComposedFields {
  const out = clone(f);
  for (const n of out.nodes) {
    const c = merged[n.id];
    if (!c) continue;
    if (n.text !== undefined || c.text !== undefined) n.text = c.text ?? "";
    if (n.items !== undefined || c.items !== undefined) n.items = (c.items ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
    if (n.url !== undefined || c.url !== undefined) {
      if (c.url) n.url = c.url;
      else delete n.url;
    }
    if (n.type === "image" && c.image) n.image = c.image;
  }
  return out;
}

/* ---------- sections ---------- */

type AnySection = { id: string; type: string; variant: string; background: string; fields: Record<string, unknown> };

const META_KEYS = ["variant", "background"] as const;

function sectionLabel(s: { type: string; fields: Record<string, unknown> }) {
  if (s.type === "composed" && typeof s.fields.name === "string") return s.fields.name;
  return s.type.charAt(0).toUpperCase() + s.type.slice(1);
}

/** Merges one existing section; returns the new section and a short summary (or null). */
function mergeSection(
  baseRow: Record<string, unknown>,
  wpRow: Record<string, unknown>,
  target: AnySection,
  toAsset: AttToAsset,
): { section: AnySection; summary: string | null } {
  const out = clone(target);
  const what: string[] = [];
  for (const k of META_KEYS) {
    const b = str(baseRow[k]);
    const w = str(wpRow[k]);
    if (b !== w && w) {
      out[k] = w;
      what.push(k === "variant" ? "layout" : "background");
    }
  }
  if (target.type === "composed") {
    const b = str(baseRow.name);
    const w = str(wpRow.name);
    if (b !== w && w) {
      out.fields.name = w;
      what.push("name");
    }
    const bc = composedContentFromRow(baseRow, toAsset);
    const wc = composedContentFromRow(wpRow, toAsset);
    if (!same(bc, wc)) {
      const tc = composedContentFromRow({ content: [] }, toAsset);
      const nodes = (target.fields as unknown as ComposedFields).nodes;
      for (const n of nodes) tc[n.id] = { text: n.text, items: n.items?.join("\n"), url: n.url, image: n.image };
      const merged = merge3(bc, wc, tc) as NodeContent;
      out.fields = applyComposedContent(out.fields as unknown as ComposedFields, merged) as unknown as Record<string, unknown>;
      const touched = changedKeys(bc, wc).map((id) => nodes.find((n) => n.id === id)?.type ?? "content");
      what.push(...new Set(touched.map((t) => (t === "image" ? "photo" : t))));
    }
  } else {
    const schema = toJson(SECTION_FIELDS[target.type as SectionType]);
    const b = fromAcf(baseRow, schema, toAsset) as Record<string, unknown>;
    const w = fromAcf(wpRow, schema, toAsset) as Record<string, unknown>;
    if (!same(b, w)) {
      out.fields = merge3(b, w, target.fields) as Record<string, unknown>;
      what.push(...changedKeys(b, w).map(human));
    }
  }
  return { section: out, summary: what.length ? `${sectionLabel(target)}: ${[...new Set(what)].join(", ")}` : null };
}

function newSectionFromRow(row: Record<string, unknown>, n: number, toAsset: AttToAsset, taken: Set<string>): AnySection | { error: string } {
  const type = String(row.acf_fc_layout ?? "");
  if (!(type in SECTION_FIELDS) || type === "header" || type === "footer") return { error: `unknown section type "${type}"` };
  if (type === "composed") return { error: "designed sections can only be added through the ACF Builder agent" };
  const fields = fromAcf(row, toJson(SECTION_FIELDS[type as SectionType]), toAsset);
  // A row that kept its section_id (e.g. a section put back in WP admin) keeps its id.
  const own = str(row.section_id);
  const id = /^[a-z0-9_]{3,40}$/.test(own) && !taken.has(own) ? own : `sec_${type}_wp${n}`.slice(0, 40);
  const candidate = { id, type, variant: str(row.variant), background: str(row.background) || "background", fields };
  const ok = SECTION_SCHEMAS[type as SectionType].safeParse(candidate);
  return ok.success ? (ok.data as AnySection) : { error: `${type} section added in WordPress is incomplete (${ok.error.issues[0]?.path.join(".")}: ${ok.error.issues[0]?.message})` };
}

/* ---------- whole spec ---------- */

export function mergeWpEdits(input: { base: WpBaseline; target: DesignSpec; wp: WpExport; media: MediaMap }): MergeResult {
  const { wp, media } = input;
  const spec = clone(input.target);
  const changes: SyncChange[] = [];
  const warnings: string[] = [];
  const newAttachments = new Set<number>();
  const byAtt = new Map(Object.entries(media).map(([assetId, att]) => [att, assetId]));
  const toAsset: AttToAsset = (att) => {
    const known = byAtt.get(att);
    if (known) return known;
    newAttachments.add(att);
    return `wp:${att}`;
  };
  const basePayload = {
    options: input.base.options as Record<string, unknown>,
    pages: input.base.pages.filter((p) => !("status" in p) || p.status !== "trash") as { slug: string; title: string; seoTitle: string; seoDescription: string; rows: Record<string, unknown>[] }[],
  };

  /* Design tokens (colors, fonts, … edited on the ACF options page). */
  {
    const schema = toJson(Tokens);
    const b = fromAcf(basePayload.options.acfb_design, schema, toAsset) as Record<string, unknown>;
    const w = fromAcf(wp.options.acfb_design, schema, toAsset) as Record<string, unknown>;
    if (isObj(wp.options.acfb_design) && !same(b, w)) {
      spec.tokens = merge3(b, w, spec.tokens) as DesignSpec["tokens"];
      changes.push({ scope: "design", summary: `Design: ${changedKeys(b, w).map(human).join(", ")}` });
    }
  }

  /* Header / footer (global options). */
  for (const which of ["header", "footer"] as const) {
    const wpRow = (wp.options[`acfb_${which}`] ?? {}) as Record<string, unknown>;
    if (!isObj(wpRow) || !Object.keys(wpRow).length) continue;
    const baseRow = basePayload.options[`acfb_${which}`] as Record<string, unknown>;
    const r = mergeSection(baseRow, wpRow, spec.global[which] as unknown as AnySection, toAsset);
    if (r.summary) {
      spec.global[which] = r.section as never;
      changes.push({ scope: which, sectionId: r.section.id, summary: r.summary });
    }
    if (which === "header") {
      const bLogo = Number(baseRow.logo) || 0;
      const wLogo = Number(wpRow.logo) || 0;
      if (bLogo !== wLogo) {
        spec.site.logoAssetId = wLogo ? toAsset(wLogo) : undefined;
        changes.push({ scope: "header", summary: wLogo ? "Logo changed" : "Logo removed" });
      }
    }
  }

  /* Pages. */
  const wpBySlug = new Map(wp.pages.map((p) => [p.slug, p]));
  const basePages = new Map(basePayload.pages.map((p) => [p.slug, p]));
  for (const page of [...spec.pages]) {
    const bp = basePages.get(page.slug);
    const wpPage = wpBySlug.get(page.slug);
    if (!bp) continue; // page added to the design after the last import: nothing to merge
    if (!wpPage || wpPage.status === "trash") {
      if (page.slug === "home" || spec.pages.length <= 1) {
        warnings.push(`The "${page.title}" page was deleted in WordPress; it's kept because the site needs it.`);
        continue;
      }
      spec.pages = spec.pages.filter((p) => p.slug !== page.slug);
      changes.push({ scope: page.slug, summary: `Page "${page.title}" removed (deleted in WordPress)` });
      continue;
    }
    if (wpPage.status !== "publish") warnings.push(`The "${page.title}" page is "${wpPage.status}" in WordPress; it will be published again on the next build.`);

    const pageEdits: string[] = [];
    if (str(wpPage.title).trim() && str(wpPage.title) !== str(bp.title)) {
      page.title = str(wpPage.title).trim().slice(0, 40);
      pageEdits.push("page title");
    }
    if (str(wpPage.seoTitle) !== str(bp.seoTitle)) {
      page.seo.title = str(wpPage.seoTitle).slice(0, 70);
      pageEdits.push("SEO title");
    }
    if (str(wpPage.seoDescription) !== str(bp.seoDescription)) {
      page.seo.description = str(wpPage.seoDescription).slice(0, 170);
      pageEdits.push("SEO description");
    }
    if (pageEdits.length) changes.push({ scope: page.slug, summary: `${page.title}: ${pageEdits.join(", ")}` });

    // Sections: WP's rows, in WP's order, matched by section_id.
    const baseRows = new Map(bp.rows.map((r) => [str(r.section_id), r]));
    const targetById = new Map(page.sections.map((s) => [s.id, s as unknown as AnySection]));
    const wpIds = new Set(wpPage.rows.map((r) => str(r.section_id)).filter(Boolean));
    const next: AnySection[] = [];
    let added = 0;
    for (const row of wpPage.rows) {
      const id = str(row.section_id);
      const t = id ? targetById.get(id) : undefined;
      const b = id ? baseRows.get(id) : undefined;
      if (t && b) {
        const r = mergeSection(b, row, t, toAsset);
        next.push(r.section);
        if (r.summary) changes.push({ scope: page.slug, sectionId: id, summary: r.summary });
      } else if (t) {
        next.push(t); // in target but not in base: nothing to compare
      } else if (!id || !b) {
        const s = newSectionFromRow(row, ++added, toAsset, new Set([...next.map((x) => x.id), ...targetById.keys()]));
        if ("error" in s) warnings.push(`${page.title}: a section added in WordPress was skipped — ${s.error}.`);
        else {
          next.push(s);
          changes.push({ scope: page.slug, sectionId: s.id, summary: `${page.title}: ${sectionLabel(s)} section added` });
        }
      }
      // id in base but removed from target since: the design change wins (stays removed)
    }
    // Sections in the base that are gone from WP were deleted in WP admin.
    for (const [id] of baseRows) {
      if (id && !wpIds.has(id) && targetById.has(id)) changes.push({ scope: page.slug, sectionId: id, summary: `${page.title}: ${sectionLabel(targetById.get(id)!)} section removed` });
    }
    // Sections added to the target after the base import (not in WP yet) keep their place.
    page.sections.forEach((s, i) => {
      if (!baseRows.has(s.id) && !next.some((x) => x.id === s.id)) next.splice(Math.min(i, next.length), 0, s as unknown as AnySection);
    });
    // Reordered = the sections present before and after are in a different order.
    const before = page.sections.map((s) => s.id);
    const after = next.map((s) => s.id);
    const common = (a: string[], b: string[]) => a.filter((id) => b.includes(id)).join(",");
    if (common(before, after) !== common(after, before)) changes.push({ scope: page.slug, summary: `${page.title}: sections reordered` });
    page.sections = next as unknown as typeof page.sections;
    if (!page.sections.length) {
      warnings.push(`${page.title}: every section was removed in WordPress; the page keeps its previous sections.`);
      page.sections = (input.target.pages.find((p) => p.slug === page.slug)?.sections ?? []) as typeof page.sections;
    }
  }

  return { spec, changes, warnings, newAttachments: [...newAttachments] };
}
