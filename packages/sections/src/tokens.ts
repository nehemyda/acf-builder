import type { Tokens } from "@acfb/design-spec";

const RADIUS = { none: "0px", sm: "4px", md: "10px", lg: "18px", full: "28px" } as const;
const SPACING = { compact: "3.5rem", comfortable: "5rem", spacious: "7rem" } as const;

/**
 * Design tokens → CSS custom properties. The same variables are emitted by the
 * WordPress theme (Phase 3), so preview and build render identically.
 */
export function tokensToCssVars(t: Tokens): Record<string, string> {
  const c = t.colors;
  return {
    "--c-primary": c.primary,
    "--c-on-primary": c.primaryContrast,
    "--c-secondary": c.secondary,
    "--c-accent": c.accent,
    "--c-bg": c.background,
    "--c-surface": c.surface,
    "--c-text": c.text,
    "--c-muted": c.textMuted,
    "--c-border": c.border,
    "--font-heading": `"${t.fonts.heading}", ui-sans-serif, system-ui, sans-serif`,
    "--font-body": `"${t.fonts.body}", ui-sans-serif, system-ui, sans-serif`,
    "--radius": RADIUS[t.radius],
    "--btn-radius": t.buttonStyle === "pill" ? "999px" : RADIUS[t.radius],
    "--sp-section": SPACING[t.spacing],
  };
}

export function googleFontsHref(t: Tokens): string {
  const fams = Array.from(new Set([t.fonts.heading, t.fonts.body]));
  const q = fams.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@400;500;600;700`).join("&");
  return `https://fonts.googleapis.com/css2?${q}&display=swap`;
}
