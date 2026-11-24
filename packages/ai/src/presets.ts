/**
 * Industry presets: the AI's starting point and the starter (no-AI) design.
 * docs/04 §3 "Industry defaults".
 */
import type { PageSectionT, Tokens } from "@acfb/design-spec";

type Plan = { type: PageSectionT["type"]; variant: string; background: "background" | "surface" | "primary" | "dark" }[];

export interface IndustryPreset {
  colors: Tokens["colors"];
  fonts: Tokens["fonts"];
  radius: Tokens["radius"];
  buttonStyle: Tokens["buttonStyle"];
  imageStyle: Tokens["imageStyle"];
  mood: string[];
  /** Section plan per page slug ("*" = fallback). */
  plans: Record<string, Plan>;
  imageQueries: { hero: string; about: string; gallery: string };
}

const P = (type: PageSectionT["type"], variant: string, background: Plan[number]["background"] = "background"): Plan[number] => ({ type, variant, background });

const LEGAL: Plan = [P("hero", "centered-text", "surface"), P("about_split", "image-right")];

export const PRESETS: Record<string, IndustryPreset> = {
  dental: {
    colors: {
      primary: "#0E7C86", primaryContrast: "#FFFFFF", secondary: "#7FD1C7", accent: "#F2B544",
      background: "#FFFFFF", surface: "#F3F8F9", text: "#14262E", textMuted: "#4F6470", border: "#DCE7EA",
    },
    fonts: { heading: "Poppins", body: "Inter" },
    radius: "lg", buttonStyle: "pill", imageStyle: "rounded",
    mood: ["clean", "calm", "trustworthy"],
    imageQueries: { hero: "smiling family at modern dental clinic", about: "friendly dentist with patient", gallery: "modern dental office interior" },
    plans: {
      home: [P("hero", "split-image-right", "surface"), P("trust_bar", "badges-text"), P("services_list", "cards-image", "surface"), P("about_split", "image-left"), P("testimonials", "grid", "surface"), P("faq", "accordion"), P("cta_banner", "solid", "primary")],
      about: [P("hero", "centered-text", "surface"), P("about_split", "image-right"), P("stats", "cards", "surface"), P("cta_banner", "solid", "primary")],
      services: [P("hero", "centered-text", "surface"), P("services_list", "alternating-rows"), P("faq", "two-column", "surface"), P("cta_banner", "solid", "primary")],
      team: [P("hero", "centered-text", "surface"), P("team", "cards-bio"), P("testimonials", "slider", "surface"), P("cta_banner", "solid", "primary")],
      contact: [P("hero", "centered-text", "surface"), P("contact", "form-map")],
      faq: [P("hero", "centered-text", "surface"), P("faq", "accordion"), P("cta_banner", "solid", "primary")],
      "*": LEGAL,
    },
  },
  restaurant: {
    colors: {
      primary: "#B4472B", primaryContrast: "#FFFFFF", secondary: "#E9B872", accent: "#E9B872",
      background: "#FFFBF5", surface: "#F6EEE2", text: "#2A1C14", textMuted: "#6B5647", border: "#E8DCCB",
    },
    fonts: { heading: "Playfair Display", body: "DM Sans" },
    radius: "sm", buttonStyle: "solid", imageStyle: "square",
    mood: ["warm", "appetizing", "bold"],
    imageQueries: { hero: "restaurant dish close-up warm light", about: "chef cooking in restaurant kitchen", gallery: "restaurant food and dining room" },
    plans: {
      home: [P("hero", "full-bg-image"), P("about_split", "image-left"), P("menu_pricing", "menu-categories", "surface"), P("gallery", "grid"), P("testimonials", "grid", "dark"), P("contact", "info-cards")],
      menu: [P("hero", "centered-text", "surface"), P("menu_pricing", "menu-categories"), P("cta_banner", "image-bg")],
      about: [P("hero", "centered-text", "surface"), P("about_split", "image-right"), P("team", "grid-photos", "surface"), P("cta_banner", "solid", "primary")],
      gallery: [P("hero", "centered-text", "surface"), P("gallery", "masonry")],
      contact: [P("hero", "centered-text", "surface"), P("contact", "form-map")],
      events: [P("hero", "centered-text", "surface"), P("about_split", "image-left"), P("cta_banner", "solid", "primary")],
      faq: [P("hero", "centered-text", "surface"), P("faq", "accordion")],
      "*": LEGAL,
    },
  },
  law: {
    colors: {
      primary: "#1B2A4A", primaryContrast: "#FFFFFF", secondary: "#B08D57", accent: "#B08D57",
      background: "#FFFFFF", surface: "#F4F5F7", text: "#141A26", textMuted: "#535C6B", border: "#DFE2E8",
    },
    fonts: { heading: "Libre Baskerville", body: "Inter" },
    radius: "none", buttonStyle: "solid", imageStyle: "square",
    mood: ["serious", "confident", "premium"],
    imageQueries: { hero: "attorney office meeting professional", about: "law firm partners portrait", gallery: "law office interior" },
    plans: {
      home: [P("hero", "split-image-right", "primary"), P("stats", "inline"), P("services_list", "cards-image", "surface"), P("team", "grid-photos"), P("testimonials", "grid", "surface"), P("cta_banner", "solid", "primary")],
      "practice-areas": [P("hero", "centered-text", "surface"), P("services_list", "alternating-rows"), P("faq", "two-column", "surface"), P("cta_banner", "solid", "primary")],
      attorneys: [P("hero", "centered-text", "surface"), P("team", "cards-bio"), P("cta_banner", "solid", "primary")],
      about: [P("hero", "centered-text", "surface"), P("about_split", "image-left"), P("stats", "cards", "surface"), P("cta_banner", "solid", "primary")],
      results: [P("hero", "centered-text", "surface"), P("services_list", "list-with-price"), P("cta_banner", "solid", "primary")],
      contact: [P("hero", "centered-text", "surface"), P("contact", "form-map")],
      faq: [P("hero", "centered-text", "surface"), P("faq", "accordion")],
      "*": LEGAL,
    },
  },
};

/** Style keywords → font pair (overrides industry default). */
export function fontsForStyle(style: string[], fallback: Tokens["fonts"]): Tokens["fonts"] {
  const s = new Set(style);
  if (s.has("luxury") || s.has("classic")) return { heading: "Playfair Display", body: "Lora" };
  if (s.has("playful")) return { heading: "Poppins", body: "Nunito" };
  if (s.has("bold")) return { heading: "Montserrat", body: "Inter" };
  if (s.has("minimal")) return { heading: "Manrope", body: "Inter" };
  if (s.has("modern")) return { heading: "Plus Jakarta Sans", body: "Inter" };
  return fallback;
}
