/**
 * Design Spec v1 — the contract between AI, preview, ACF compiler and QA.
 * Source of truth: docs/04-design-spec-and-sections.md
 */
import { z } from "zod";

/* ---------- Shared building blocks ---------- */

export const ICONS = [
  "check", "star", "heart", "shield-check", "clock", "phone", "map-pin", "calendar", "smile", "sparkles",
  "award", "users", "briefcase", "scale", "gavel", "utensils", "chef-hat", "wine", "leaf", "flame",
  "thumbs-up", "zap", "baby", "home", "credit-card", "badge-check", "handshake", "building", "graduation-cap",
  "message-circle", "camera", "coffee", "activity", "syringe", "stethoscope", "globe", "lock", "truck", "gift", "target",
] as const;
export type IconName = (typeof ICONS)[number];

/** Curated Google Fonts (docs/04 §5 rule 5). */
export const FONTS = [
  "Inter", "Poppins", "Montserrat", "DM Sans", "Manrope", "Plus Jakarta Sans", "Outfit", "Work Sans", "Nunito", "Raleway",
  "Playfair Display", "Lora", "Merriweather", "Source Serif 4", "Libre Baskerville", "Cormorant Garamond",
] as const;

export const BACKGROUNDS = ["background", "surface", "primary", "dark"] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "6-digit hex color");

export const Cta = z.object({
  label: z.string().min(1).max(30),
  url: z.string().min(1).max(300),
});
export type Cta = z.infer<typeof Cta>;

/** Uploaded asset, or a stock-photo search query resolved later. */
export const ImageRef = z.object({
  assetId: z.string().optional(),
  query: z.string().max(80).optional(),
  alt: z.string().max(140),
});
export type ImageRef = z.infer<typeof ImageRef>;

const text = (max: number) => z.string().max(max);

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
  }),
  fonts: z.object({ heading: z.enum(FONTS), body: z.enum(FONTS) }),
  radius: z.enum(["none", "sm", "md", "lg", "full"]),
  spacing: z.enum(["compact", "comfortable", "spacious"]),
  buttonStyle: z.enum(["solid", "outline", "pill"]),
  imageStyle: z.enum(["square", "rounded", "soft-shadow"]),
  mood: z.array(z.string().max(20)).max(5),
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
  footer: z.object({
    about: text(200).optional(),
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

export const DesignSpec = z.object({
  specVersion: z.literal("1.0"),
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
