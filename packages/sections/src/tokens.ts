import { googleFontsUrl, type Tokens } from "@acfb/design-spec";

/*
 * Design tokens → CSS custom properties. wordpress/starter-theme/inc/helpers.php
 * (acfb_css_vars) emits the same variables from the same tables — change both together.
 */
export const RADIUS = { none: "0px", sm: "4px", md: "10px", lg: "18px", full: "28px" } as const;
const SPACING = { compact: "3.5rem", comfortable: "5rem", spacious: "7rem" } as const;

/** Composed-section padding scale by density (tokens.spacing). Fluid: smaller on phones. */
export const SECTION_SPACE = {
  compact: { xs: "clamp(1.25rem,2.5vw,1.75rem)", sm: "clamp(2rem,4vw,2.75rem)", md: "clamp(2.5rem,5.5vw,4rem)", lg: "clamp(3rem,7vw,5.5rem)", xl: "clamp(4rem,9vw,7rem)" },
  comfortable: { xs: "clamp(1.5rem,3vw,2rem)", sm: "clamp(2.5rem,5vw,3.5rem)", md: "clamp(3rem,7vw,5rem)", lg: "clamp(4rem,9vw,7rem)", xl: "clamp(5rem,12vw,9.5rem)" },
  spacious: { xs: "clamp(1.75rem,3.5vw,2.5rem)", sm: "clamp(3rem,6vw,4.5rem)", md: "clamp(3.5rem,8.5vw,6.5rem)", lg: "clamp(4.5rem,11vw,9rem)", xl: "clamp(6rem,14vw,12rem)" },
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
  calm: { dur: "620ms", dist: "16px", stagger: 70 },
  crisp: { dur: "400ms", dist: "14px", stagger: 50 },
  editorial: { dur: "760ms", dist: "28px", stagger: 90 },
  energetic: { dur: "340ms", dist: "36px", stagger: 60 },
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
    "--display-weight": t.displayWeight ?? "700",
    "--display-case": t.displayCase === "upper" ? "uppercase" : "none",
    "--radius": RADIUS[t.radius],
    "--btn-radius": pill ? "999px" : t.mask === "sharp" || t.mask === "cut" ? "2px" : RADIUS[t.radius],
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
  return googleFontsUrl([t.fonts.heading, t.fonts.body]);
}
