/**
 * Approved Design Spec → import payload for the theme's tools/import.php
 * (ACF values by field name; images as attachment IDs).
 */
import { SECTION_FIELDS, Tokens, type ComposedFields, type DesignSpec } from "@acfb/design-spec";

const KIND_LABEL: Record<string, string> = {
  heading: "Heading", text: "Text", label: "Label", button: "Button", image: "Photo", badge: "Badge", quote: "Review",
  list: "List", marquee: "Scrolling text", watermark: "Background word", rating: "Rating",
};

/** Composed section → ACF row: structure JSON + one editable content row per text/link/photo node. */
export function composedRow(f: ComposedFields, media: MediaMap) {
  const content = f.nodes
    .filter((n) => n.text !== undefined || n.items?.length || n.url || n.image)
    .map((n) => ({
      node: n.id,
      kind: KIND_LABEL[n.type] ?? n.type,
      text: n.text ?? "",
      items: (n.items ?? []).join("\n"),
      url: n.url ?? "",
      image: n.image?.assetId && media[n.image.assetId] ? media[n.image.assetId] : "",
      image_query: n.image ? n.image.query ?? n.image.alt ?? "" : "",
    }));
  return { name: f.name, role: f.role, container: f.container, pad: f.pad, nodes_json: JSON.stringify(f.nodes), content };
}
import { snake, toAcf, toJson, type MediaMap } from "./fields";

export interface ImportPayload {
  site: { name: string; tagline: string };
  options: { acfb_design: unknown; acfb_header: unknown; acfb_footer: unknown };
  pages: { slug: string; title: string; order: number; seoTitle: string; seoDescription: string; rows: Record<string, unknown>[] }[];
}

/** All asset ids referenced by a spec (to import into the WP media library first). */
export function assetIds(spec: DesignSpec): string[] {
  const ids = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (k === "assetId" && typeof x === "string") ids.add(x);
        else walk(x);
      }
    }
  };
  walk(spec);
  if (spec.site.logoAssetId) ids.add(spec.site.logoAssetId);
  return [...ids];
}

/** Collects alt text per asset (applied to the attachment on import). */
export function assetAlts(spec: DesignSpec): Record<string, string> {
  const alts: Record<string, string> = {};
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.assetId === "string" && typeof o.alt === "string") alts[o.assetId] ??= o.alt;
      Object.values(o).forEach(walk);
    }
  };
  walk(spec);
  return alts;
}

export function specToPayload(spec: DesignSpec, media: MediaMap): ImportPayload {
  const tokens = toAcf(spec.tokens, toJson(Tokens), media);
  const h = spec.global.header;
  const f = spec.global.footer;
  const meta = (s: { id: string; variant: string; background: string }) => ({ section_id: s.id, variant: s.variant, background: s.background });

  return {
    site: { name: spec.site.name, tagline: (h.fields.logoText ?? "").slice(0, 100) },
    options: {
      acfb_design: tokens,
      acfb_header: {
        ...meta(h),
        logo: spec.site.logoAssetId && media[spec.site.logoAssetId] ? media[spec.site.logoAssetId] : "",
        ...(toAcf(h.fields, toJson(SECTION_FIELDS.header), media) as object),
      },
      acfb_footer: { ...meta(f), ...(toAcf(f.fields, toJson(SECTION_FIELDS.footer), media) as object) },
    },
    pages: spec.pages.map((p, i) => ({
      slug: p.slug,
      title: p.title,
      order: i,
      seoTitle: p.seo.title,
      seoDescription: p.seo.description,
      rows: p.sections.map((s) => ({
        acf_fc_layout: s.type,
        ...meta(s),
        ...(s.type === "composed" ? composedRow(s.fields, media) : (toAcf(s.fields, toJson(SECTION_FIELDS[s.type]), media) as object)),
      })),
    })),
  };
}

export { snake };
