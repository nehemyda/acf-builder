/** Server-side paging for list pages: ?page=N (1-based), fixed page size. */
export const PAGE_SIZE = 25;

export interface Paging {
  page: number;
  size: number;
  offset: number;
}

export function parsePage(sp: Record<string, string | string[] | undefined>, size = PAGE_SIZE): Paging {
  const raw = typeof sp.page === "string" ? Number.parseInt(sp.page, 10) : 1;
  const page = Number.isFinite(raw) && raw > 0 ? Math.min(raw, 10_000) : 1;
  return { page, size, offset: (page - 1) * size };
}

/** Keeps the current query (filters, sort) and sets/removes keys; page 1 is dropped from the URL. */
export function withParams(path: string, current: Record<string, string | undefined>, patch: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...patch })) {
    if (v === undefined || v === "" || (k === "page" && String(v) === "1")) continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}
