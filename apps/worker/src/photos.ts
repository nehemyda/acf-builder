/**
 * Stock photos for image placeholders ({ query } in the Design Spec).
 * Provider order: Unsplash (UNSPLASH_ACCESS_KEY) → Pexels (PEXELS_API_KEY) →
 * Openverse public-domain / CC0 only (no key, no attribution required).
 * Photos are saved as project assets (kind "stock") with credit + license.
 */
import { randomUUID } from "node:crypto";
import { assets, db, eq, projects } from "@acfb/db";
import type { DesignSpec, ImageRef } from "@acfb/design-spec";
import { putObject } from "./storage";

const UA = "acf-builder/1.0 (local demo)";
const MAX_BYTES = 12 * 1024 * 1024;

interface Found {
  url: string;
  width: number;
  height: number;
  provider: "unsplash" | "pexels" | "openverse";
  credit: string;
  license: string;
  sourceUrl: string;
  id: string;
  /** Unsplash requires pinging this when a photo is used. */
  trackUrl?: string;
}

type Orientation = "landscape" | "portrait" | "squarish";

async function json(url: string, headers: Record<string, string> = {}) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { "User-Agent": UA, ...headers }, signal: AbortSignal.timeout(25_000) });
    // Anonymous Openverse is rate-limited: wait and retry once.
    if (r.status === 429 && attempt === 0) {
      await new Promise((res) => setTimeout(res, 6000));
      continue;
    }
    if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
    return r.json() as Promise<Record<string, unknown>>;
  }
}

export const NO_PROVIDER = "No stock photo provider: add UNSPLASH_ACCESS_KEY (or PEXELS_API_KEY) to .env";

const STOP = new Set(["a", "an", "the", "of", "at", "in", "on", "with", "and", "for", "to", "from", "modern", "friendly", "happy", "professional", "close", "up", "photo"]);

const INDUSTRY_HINT: Record<string, string> = { dental: "dentist", restaurant: "restaurant food", law: "lawyer office" };

/**
 * "dentist holding teeth whitening shade guide" → [full, "dentist holding teeth", "dentist holding", "dentist"].
 * Subjects come first in our queries, so trim from the end; finish with the industry term
 * (a lone trailing word like "guide" finds unrelated photos).
 */
function broaden(query: string, industry?: string): string[] {
  const words = query.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const key = words.filter((w) => !STOP.has(w));
  const out = [query, key.slice(0, 3).join(" "), key.slice(0, 2).join(" "), INDUSTRY_HINT[industry ?? ""] ?? key[0] ?? query];
  return [...new Set(out.filter((q) => q.trim().length > 2))];
}

/** Tries the exact query, then broader versions, until there are results. */
async function searchBroad(query: string, orientation: Orientation, industry?: string): Promise<Found[]> {
  let lastError: unknown;
  for (const q of broaden(query, industry)) {
    // One slow or failing query must not stop the broader ones.
    const found = await search(q, orientation).catch((e) => {
      lastError = e;
      return [] as Found[];
    });
    if (found.length >= 2) return found;
    await new Promise((res) => setTimeout(res, 800));
  }
  if (lastError) throw lastError;
  return [];
}

async function search(query: string, orientation: Orientation): Promise<Found[]> {
  const q = encodeURIComponent(query);
  if (process.env.UNSPLASH_ACCESS_KEY) {
    const d = await json(`https://api.unsplash.com/search/photos?query=${q}&per_page=10&orientation=${orientation}&content_filter=high`, {
      Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}`,
    });
    return ((d.results as Record<string, any>[]) ?? []).map((p) => ({
      url: `${p.urls.raw}&w=1600&q=80&fm=jpg&fit=max`,
      width: p.width,
      height: p.height,
      provider: "unsplash" as const,
      credit: `Photo by ${p.user?.name ?? "Unknown"} on Unsplash`,
      license: "Unsplash License",
      sourceUrl: p.links?.html ?? "",
      id: p.id,
      trackUrl: p.links?.download_location,
    }));
  }
  if (process.env.PEXELS_API_KEY) {
    const d = await json(`https://api.pexels.com/v1/search?query=${q}&per_page=10&orientation=${orientation === "squarish" ? "square" : orientation}`, {
      Authorization: process.env.PEXELS_API_KEY,
    });
    return ((d.photos as Record<string, any>[]) ?? []).map((p) => ({
      url: p.src?.large2x ?? p.src?.large,
      width: p.width,
      height: p.height,
      provider: "pexels" as const,
      credit: `Photo by ${p.photographer ?? "Unknown"} on Pexels`,
      license: "Pexels License",
      sourceUrl: p.url ?? "",
      id: String(p.id),
    }));
  }
  // Openverse (public domain / CC0) is opt-in: its results are mostly government archive photos,
  // not client-ready stock (checked Nov 2026). Without a key, placeholders stay.
  if (process.env.STOCK_PHOTOS_OPENVERSE !== "1") throw new Error(NO_PROVIDER);
  const aspect = orientation === "landscape" ? "wide" : orientation === "portrait" ? "tall" : "square";
  // Prefer the right shape; fall back to any shape if that finds too little.
  let d = await json(`https://api.openverse.org/v1/images/?q=${q}&license=cc0,pdm&aspect_ratio=${aspect}&mature=false&page_size=20`);
  if (((d.results as unknown[]) ?? []).length < 3) d = await json(`https://api.openverse.org/v1/images/?q=${q}&license=cc0,pdm&mature=false&page_size=20`);
  return ((d.results as Record<string, any>[]) ?? [])
    .filter((p) => (p.width ?? 0) >= 1000)
    .map((p) => ({
      url: p.url,
      width: p.width,
      height: p.height,
      provider: "openverse" as const,
      credit: `${p.title ?? "Photo"} — ${p.creator ?? "unknown"} (${String(p.license).toUpperCase()}) via ${p.source}`,
      license: String(p.license).toUpperCase(),
      sourceUrl: p.foreign_landing_url ?? "",
      id: p.id,
    }));
}

async function download(f: Found): Promise<{ bytes: Uint8Array; mime: string }> {
  const r = await fetch(f.url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(30_000) });
  const mime = (r.headers.get("content-type") ?? "").split(";")[0]!.trim();
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error(`Bad image response (${r.status} ${mime})`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES || bytes.byteLength < 10_000) throw new Error("Image too large or too small");
  if (f.trackUrl) fetch(`${f.trackUrl}&client_id=${process.env.UNSPLASH_ACCESS_KEY}`).catch(() => undefined);
  return { bytes, mime };
}

/** Which images in the spec still need a photo. */
export function placeholderRefs(spec: DesignSpec): ImageRef[] {
  const refs: ImageRef[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if ("alt" in o && "query" in o && !o.assetId && typeof o.query === "string" && o.query) refs.push(o as unknown as ImageRef);
      else Object.values(o).forEach(walk);
    }
  };
  walk(spec.pages);
  return refs;
}

/**
 * Fills placeholder images in place (mutates `spec`). Same query → different
 * photos where possible. Returns how many were filled and the provider used.
 */
export async function fillStockPhotos(spec: DesignSpec, projectId: string, max = 40): Promise<{ filled: number; failed: number; provider: string | null; errors: string[] }> {
  const errors: string[] = [];
  if (!process.env.UNSPLASH_ACCESS_KEY && !process.env.PEXELS_API_KEY && process.env.STOCK_PHOTOS_OPENVERSE !== "1") {
    return { filled: 0, failed: placeholderRefs(spec).length, provider: null, errors: [NO_PROVIDER] };
  }
  const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!project) throw new Error("Project not found");
  // A query that is really one of this project's photo ids (an older revision bug) points back at that photo.
  const own = new Set((await db.select({ id: assets.id }).from(assets).where(eq(assets.projectId, project.id))).map((a) => a.id));
  for (const ref of placeholderRefs(spec)) {
    if (own.has(ref.query!.trim())) {
      ref.assetId = ref.query!.trim();
      delete ref.query;
    }
  }
  const refs = placeholderRefs(spec).slice(0, max);
  const used = new Set<string>();
  const cache = new Map<string, Found[]>();
  let filled = 0;
  let failed = 0;
  let provider: string | null = null;

  for (const ref of refs) {
    const query = ref.query!;
    try {
      const orientation: Orientation = /portrait|headshot|team member|doctor|attorney|chef/i.test(query) ? "portrait" : "landscape";
      const key = `${query}|${orientation}`;
      if (!cache.has(key)) cache.set(key, await searchBroad(query, orientation, spec.site.industry));
      const list = cache.get(key)!;
      let saved = false;
      for (const f of list) {
        if (used.has(f.id)) continue;
        try {
          const { bytes, mime } = await download(f);
          const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
          const storageKey = `org/${project.organizationId}/projects/${project.id}/stock/${randomUUID()}.${ext}`;
          await putObject(storageKey, bytes, mime);
          const [a] = await db
            .insert(assets)
            .values({
              organizationId: project.organizationId,
              projectId: project.id,
              kind: "stock",
              tag: "stock",
              fileName: `${query.slice(0, 50).replace(/[^a-z0-9]+/gi, "-")}.${ext}`,
              storageKey,
              mime,
              bytes: bytes.byteLength,
              width: f.width,
              height: f.height,
              sourceMeta: { provider: f.provider, credit: f.credit, license: f.license, sourceUrl: f.sourceUrl, query },
            })
            .returning();
          ref.assetId = a!.id;
          used.add(f.id);
          provider = f.provider;
          filled++;
          saved = true;
          break;
        } catch (e) {
          used.add(f.id); // try the next result
          if (errors.length < 5) errors.push(`${query}: ${(e as Error).message.slice(0, 120)}`);
        }
      }
      if (!saved) {
        failed++;
        if (!list.length && errors.length < 5) errors.push(`${query}: no results`);
      }
    } catch (e) {
      failed++;
      if (errors.length < 5) errors.push(`${query}: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  return { filled, failed, provider, errors };
}
