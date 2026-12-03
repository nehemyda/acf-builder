import { googleFontsUrl, type Tokens } from "@acfb/design-spec";

/*
 * Design tokens → CSS custom properties. wordpress/starter-theme/inc/helpers.php
 * (acfb_css_vars) emits the same variables from the same tables — change both together.
 */
export const RADIUS = { none: "0px", sm: "4px", md: "8px", lg: "14px", full: "24px" } as const;
/** Buttons stay crisp (4–6px) unless the site is pill-shaped; big rounded buttons read as a template. */
export const BTN_RADIUS = { none: "0px", sm: "4px", md: "6px", lg: "6px", full: "999px" } as const;
const SPACING = { compact: "3.5rem", comfortable: "5rem", spacious: "7rem" } as const;

/** Composed-section padding scale by density (tokens.spacing). Fluid: smaller on phones. */
export const SECTION_SPACE = {
  compact: { xs: "clamp(1.25rem,2.5vw,1.75rem)", sm: "clamp(2rem,4vw,2.75rem)", md: "clamp(2.5rem,5vw,3.75rem)", lg: "clamp(3rem,6vw,5rem)", xl: "clamp(3.75rem,7.5vw,6rem)" },
  comfortable: { xs: "clamp(1.5rem,3vw,2rem)", sm: "clamp(2.25rem,4.5vw,3rem)", md: "clamp(3rem,6vw,4.5rem)", lg: "clamp(3.75rem,7.5vw,6rem)", xl: "clamp(4.5rem,9vw,7rem)" },
  spacious: { xs: "clamp(1.75rem,3.5vw,2.25rem)", sm: "clamp(2.5rem,5vw,3.5rem)", md: "clamp(3.25rem,6.5vw,5rem)", lg: "clamp(4rem,8vw,6.5rem)", xl: "clamp(5rem,10vw,8rem)" },
} as const;

/** Mask families (knowledge/04-imagery.md): border-radius shorthand + optional clip-path. */
export const MASKS = {
  arch: { r: "999px 999px var(--radius) var(--radius)", clip: "none" },
  pill: { r: "999px", clip: "none" },
  soft: { r: "2rem", clip: "none" },
  corner: { r: "var(--radius) 7rem var(--radius) var(--radius)", clip: "none" },
  circle: { r: "9999px", clip: "none" },
  sharp: { r: "2px", clip: "none" },
  cut: { r: "0px", clip: "polygon(0 0,calc(100% - 3.5rem) 0,100% 3.5rem,100% 100%,0 100%)" },
} as const;

/** Motion personalities (knowledge/05-motion.md): duration, distance, stagger (ms). */
export const MOTION = {
  calm: { dur: "520ms", dist: "14px", stagger: 60 },
  crisp: { dur: "380ms", dist: "12px", stagger: 45 },
  editorial: { dur: "600ms", dist: "20px", stagger: 70 },
  energetic: { dur: "340ms", dist: "28px", stagger: 50 },
} as const;

export function tokensToCssVars(t: Tokens): Record<string, string> {
  const c = t.colors;
  const mask = t.mask ? MASKS[t.mask] : { r: "var(--radius)", clip: "none" };
  const motion = MOTION[t.motion ?? "calm"];
  const sp = SECTION_SPACE[t.spacing];
  const pill = t.buttonStyle === "pill" || t.mask === "pill" || t.mask === "arch" || t.mask === "circle";
  return {
    "--c-primary": c.primary,
    "--c-on-primary": c.primaryContrast,
    "--c-btn": c.button ?? c.primary,
    "--c-on-btn": c.onButton ?? c.primaryContrast,
    "--c-secondary": c.secondary,
    "--c-accent": c.accent,
    "--c-bg": c.background,
    "--c-surface": c.surface,
    "--c-text": c.text,
    "--c-muted": c.textMuted,
    "--c-border": c.border,
    "--c-dark": c.dark ?? c.text,
    "--c-on-dark": c.onDark ?? c.background,
    "--c-accent-on-dark": c.accentOnDark ?? c.onDark ?? c.background,
    "--c-tint": `color-mix(in oklab, ${c.primary} 8%, ${c.background})`,
    "--font-heading": `"${t.fonts.heading}", ui-sans-serif, system-ui, sans-serif`,
    "--font-body": `"${t.fonts.body}", ui-sans-serif, system-ui, sans-serif`,
    "--font-accent": `"${t.fonts.accent ?? t.fonts.heading}", ui-serif, Georgia, serif`,
    "--display-weight": t.displayWeight ?? "700",
    "--display-case": t.displayCase === "upper" ? "uppercase" : "none",
    "--radius": RADIUS[t.radius],
    "--btn-radius": pill ? "999px" : t.mask === "sharp" || t.mask === "cut" ? "2px" : BTN_RADIUS[t.radius],
    "--mask-r": mask.r,
    "--mask-clip": mask.clip,
    "--sp-section": SPACING[t.spacing],
    "--sp-xs": sp.xs,
    "--sp-sm": sp.sm,
    "--sp-md": sp.md,
    "--sp-lg": sp.lg,
    "--sp-xl": sp.xl,
    "--m-dur": motion.dur,
    "--m-dist": motion.dist,
  };
}

export function googleFontsHref(t: Tokens): string {
  return googleFontsUrl([t.fonts.heading, t.fonts.body, ...(t.fonts.accent ? [t.fonts.accent] : [])]);
}
