/**
 * Design Spec v1 — the contract between AI, preview, ACF compiler and QA.
 * Source of truth: docs/04-design-spec-and-sections.md
 */
import { z } from "zod";

export * from "./schema-base";
import { BACKGROUNDS, Cta, ICONS, ImageRef, hex } from "./schema-base";
import { FONTS } from "./fonts";
import { ComposedFields } from "./composed";
export { FONTS };

const text = (max: number) => z.string().max(max);

/** knowledge/04-imagery.md and 05-motion.md */
export const MASK_FAMILIES = ["arch", "pill", "soft", "corner", "circle", "sharp", "cut"] as const;
export const MOTION_PERSONALITIES = ["calm", "crisp", "editorial", "energetic"] as const;

/* ---------- Tokens ---------- */

export const Tokens = z.object({
  colors: z.object({
    primary: hex,
    primaryContrast: hex,
    secondary: hex,
    accent: hex,
    background: hex,
    surface: hex,
    text: hex,
    textMuted: hex,
    border: hex,
    /** v2: deep brand-tinted anchor surface + its text (knowledge/03-color.md). Falls back to text/background. */
    dark: hex.optional(),
    onDark: hex.optional(),
    /** Computed by the validator: primary adjusted to read on `dark`. */
    accentOnDark: hex.optional(),
    /** Optional button fill when it differs from primary (e.g. a light yellow button with dark text, which
     *  can't be primary because primary is also used as text). Falls back to primary/primaryContrast. */
    button: hex.optional(),
    onButton: hex.optional(),
  }),
  /** accent: the italic second voice of two-tone headings (`*phrase*`); defaults to the heading face. */
  fonts: z.object({ heading: z.enum(FONTS), body: z.enum(FONTS), accent: z.enum(FONTS).optional() }),
  radius: z.enum(["none", "sm", "md", "lg", "full"]),
  spacing: z.enum(["compact", "comfortable", "spacious"]),
  buttonStyle: z.enum(["solid", "outline", "pill"]),
  imageStyle: z.enum(["square", "rounded", "soft-shadow"]),
  mood: z.array(z.string().max(20)).max(5),
  /** v2 */
  displayWeight: z.enum(["300", "400", "500", "600", "700", "800"]).optional(),
  displayCase: z.enum(["none", "upper"]).optional(),
  mask: z.enum(MASK_FAMILIES).optional(),
  motion: z.enum(MOTION_PERSONALITIES).optional(),
});
export type Tokens = z.infer<typeof Tokens>;

/* ---------- Section field schemas (one per type) ---------- */

export const SECTION_FIELDS = {
  header: z.object({
    logoText: text(40),
    cta: Cta.optional(),
    phone: text(30).optional(),
    showPhone: z.boolean(),
  }),
  hero: z.object({
    eyebrow: text(50).optional(),
    headline: z.string().min(1).max(70),
    subheadline: text(160),
    primaryCta: Cta,
    secondaryCta: Cta.optional(),
    image: ImageRef.optional(),
    overlayOpacity: z.number().min(0).max(80).optional(),
  }),
  trust_bar: z.object({
    title: text(60).optional(),
    items: z.array(z.object({ icon: z.enum(ICONS).optional(), label: z.string().min(1).max(40) })).min(3).max(8),
  }),
  features_grid: z.object({
    title: z.string().min(1).max(70),
    intro: text(200).optional(),
    items: z.array(z.object({ icon: z.enum(ICONS), title: z.string().min(1).max(40), text: text(140) })).min(3).max(8),
  }),
  services_list: z.object({
    title: z.string().min(1).max(70),
    intro: text(200).optional(),
    items: z
      .array(
        z.object({
          title: z.string().min(1).max(60),
          text: text(200),
          price: text(30).optional(),
          image: ImageRef.optional(),
          link: text(300).optional(),
        }),
      )
      .min(2)
      .max(12),
  }),
  about_split: z.object({
    eyebrow: text(50).optional(),
    title: z.string().min(1).max(70),
    text: text(900),
    image: ImageRef,
    bullets: z.array(text(80)).max(6),
    cta: Cta.optional(),
  }),
  stats: z.object({
    title: text(70).optional(),
    items: z.array(z.object({ value: z.string().min(1).max(10), label: z.string().min(1).max(40) })).min(2).max(4),
  }),
  testimonials: z.object({
    title: z.string().min(1).max(70),
    items: z
      .array(
        z.object({
          quote: z.string().min(1).max(300),
          name: z.string().min(1).max(60),
          role: text(60).optional(),
          rating: z.number().int().min(1).max(5).optional(),
        }),
      )
      .min(1)
      .max(9),
  }),
  team: z.object({
    title: z.string().min(1).max(70),
    intro: text(200).optional(),
    members: z
      .array(
        z.object({
          name: z.string().min(1).max(60),
          role: text(60),
          bio: text(300).optional(),
          credentials: text(120).optional(),
          photo: ImageRef.optional(),
        }),
      )
      .min(1)
      .max(12),
  }),
  gallery: z.object({
    title: text(70).optional(),
    images: z.array(ImageRef).min(3).max(12),
  }),
  menu_pricing: z.object({
    title: z.string().min(1).max(70),
    intro: text(200).optional(),
    categories: z
      .array(
        z.object({
          name: z.string().min(1).max(40),
          items: z
            .array(
              z.object({
                name: z.string().min(1).max(60),
                description: text(160).optional(),
                price: text(20).optional(),
                tags: z.array(text(20)).max(4).optional(),
              }),
            )
            .min(1)
            .max(20),
        }),
      )
      .min(1)
      .max(8),
  }),
  faq: z.object({
    title: z.string().min(1).max(70),
    intro: text(200).optional(),
    items: z.array(z.object({ question: z.string().min(1).max(140), answer: z.string().min(1).max(400) })).min(2).max(12),
  }),
  cta_banner: z.object({
    title: z.string().min(1).max(80),
    text: text(200).optional(),
    cta: Cta,
    secondaryCta: Cta.optional(),
    image: ImageRef.optional(),
  }),
  contact: z.object({
    title: z.string().min(1).max(70),
    intro: text(200).optional(),
    address: text(200).optional(),
    phone: text(30).optional(),
    email: text(120).optional(),
    hours: z.array(z.object({ days: text(40), time: text(40) })).max(7),
    showMap: z.boolean(),
    showForm: z.boolean(),
    bookingUrl: text(300).optional(),
  }),
  composed: ComposedFields,
  footer: z.object({
    about: text(200).optional(),
    /** Closing band above the footer columns: a short line + the site's main action. */
    ctaHeading: text(80).optional(),
    cta: Cta.optional(),
    /** Contact block (local businesses repeat these in the footer). */
    address: text(200).optional(),
    phone: text(30).optional(),
    email: text(120).optional(),
    hours: z.array(z.object({ days: text(40), time: text(40) })).max(7).default([]),
    columns: z
      .array(z.object({ title: z.string().min(1).max(30), links: z.array(z.object({ label: z.string().min(1).max(40), url: z.string().min(1).max(300) })).max(8) }))
      .max(3),
    social: z
      .array(z.object({ platform: z.enum(["facebook", "instagram", "linkedin", "x", "youtube", "tiktok", "google"]), url: z.string().min(1).max(300) }))
      .max(7),
    legalText: text(120).optional(),
    disclaimer: text(600).optional(),
  }),
} as const;

export type SectionType = keyof typeof SECTION_FIELDS;
export const SECTION_TYPES = Object.keys(SECTION_FIELDS) as SectionType[];
export const GLOBAL_SECTION_TYPES = ["header", "footer"] as const satisfies readonly SectionType[];
export const PAGE_SECTION_TYPES = SECTION_TYPES.filter((t) => t !== "header" && t !== "footer") as Exclude<SectionType, "header" | "footer">[];

export const SECTION_VARIANTS = {
  header: ["logo-left-cta", "centered", "transparent-over-hero"],
  hero: ["split-image-right", "full-bg-image", "centered-text"],
  trust_bar: ["logos", "badges-text"],
  features_grid: ["icons-3col", "icons-4col", "cards"],
  services_list: ["cards-image", "list-with-price", "alternating-rows"],
  about_split: ["image-left", "image-right"],
  stats: ["inline", "cards"],
  testimonials: ["slider", "grid"],
  team: ["grid-photos", "cards-bio"],
  gallery: ["grid", "masonry"],
  menu_pricing: ["menu-categories", "pricing-tiers"],
  faq: ["accordion", "two-column"],
  cta_banner: ["solid", "image-bg"],
  contact: ["form-map", "info-cards"],
  composed: ["custom"],
  footer: ["columns", "simple"],
} as const satisfies Record<SectionType, readonly [string, ...string[]]>;

export const SECTION_LABELS: Record<SectionType, string> = {
  header: "Header",
  hero: "Hero",
  trust_bar: "Trust bar",
  features_grid: "Features",
  services_list: "Services",
  about_split: "About",
  stats: "Stats",
  testimonials: "Testimonials",
  team: "Team",
  gallery: "Gallery",
  menu_pricing: "Menu / pricing",
  faq: "FAQ",
  cta_banner: "Call to action",
  contact: "Contact",
  composed: "Designed section",
  footer: "Footer",
};

function sectionSchema<T extends SectionType>(type: T) {
  return z.object({
    id: z.string().regex(/^[a-z0-9_]{3,40}$/),
    type: z.literal(type),
    variant: z.enum(SECTION_VARIANTS[type]),
    background: z.enum(BACKGROUNDS),
    fields: SECTION_FIELDS[type],
  });
}

export const SECTION_SCHEMAS = Object.fromEntries(SECTION_TYPES.map((t) => [t, sectionSchema(t)])) as unknown as {
  [K in SectionType]: ReturnType<typeof sectionSchema<K>>;
};

export const PageSection = z.discriminatedUnion("type", PAGE_SECTION_TYPES.map((t) => SECTION_SCHEMAS[t]) as unknown as [
  ReturnType<typeof sectionSchema<"hero">>,
  ...ReturnType<typeof sectionSchema<"hero">>[],
]);
export type Section<T extends SectionType = SectionType> = {
  [K in T]: z.infer<(typeof SECTION_SCHEMAS)[K]>;
}[T];
export type PageSectionT = Section<Exclude<SectionType, "header" | "footer">>;

export const Page = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,40}$/),
  title: z.string().min(1).max(40),
  seo: z.object({ title: z.string().max(70), description: z.string().max(170) }),
  sections: z.array(PageSection).min(1).max(12),
});
export type Page = Omit<z.infer<typeof Page>, "sections"> & { sections: PageSectionT[] };

/**
 * v2: the dealt design direction (knowledge/09-direction-deck.md) and the AI's art direction.
 * Stored so the org's history can avoid repeating combinations.
 */
export const Direction = z.object({
  cards: z.object({
    hero: z.string().max(30),
    palette: z.string().max(30),
    type: z.string().max(30),
    mask: z.enum(MASK_FAMILIES),
    motif: z.string().max(30),
    density: z.enum(["airy", "balanced", "compact"]),
    motion: z.enum(MOTION_PERSONALITIES),
    layout: z.string().max(30),
  }),
  concept: z.string().max(80),
  subject: z.string().max(600),
  signature: z.string().max(300),
  typeRationale: z.string().max(300),
  paletteRationale: z.string().max(300),
  rhythm: z.string().max(400),
  brokenConvention: z.string().max(300),
  knowledgeVersion: z.string().max(20),
  seed: z.number().int(),
});
export type Direction = z.infer<typeof Direction>;

export const DesignSpec = z.object({
  specVersion: z.enum(["1.0", "2.0"]),
  direction: Direction.optional(),
  site: z.object({
    name: z.string().min(1).max(80),
    industry: z.string(),
    language: z.string().default("en"),
    logoAssetId: z.string().optional(),
    seo: z.object({ titleTemplate: z.string().max(80) }),
  }),
  tokens: Tokens,
  global: z.object({ header: SECTION_SCHEMAS.header, footer: SECTION_SCHEMAS.footer }),
  pages: z.array(Page).min(1).max(8),
});
export type DesignSpec = Omit<z.infer<typeof DesignSpec>, "pages" | "global"> & {
  global: { header: Section<"header">; footer: Section<"footer"> };
  pages: Page[];
};
