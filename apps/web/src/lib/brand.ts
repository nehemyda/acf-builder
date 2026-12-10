import { z } from "zod";

/**
 * White-label brand of a partner, stored in organizations.settings.brand. What clients see
 * (portal header, public CC form) instead of "ACF Builder". Every field is optional.
 */
export interface Brand {
  /** Name clients see; falls back to the partner name. */
  name: string | null;
  /** Accent colour (#rrggbb) for the badge and headings clients see. */
  color: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  website: string | null;
}

const opt = (s: z.ZodString) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), s.nullable());

export const brandSchema = z.object({
  name: opt(z.string().trim().max(80)),
  color: opt(z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Colour must look like #0f6b5c.")),
  supportEmail: opt(z.string().trim().email("Support email is not a valid email.").max(120)),
  supportPhone: opt(z.string().trim().max(40)),
  website: opt(z.string().trim().url("Website must start with https://").max(200)),
});

export function readBrand(settings: Record<string, unknown> | null | undefined): Brand {
  const r = brandSchema.safeParse(settings?.brand ?? {});
  return r.success
    ? (r.data as Brand)
    : { name: null, color: null, supportEmail: null, supportPhone: null, website: null };
}

/** Up to two initials for the brand badge, e.g. "Brightpath Digital" → "BD". */
export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}
