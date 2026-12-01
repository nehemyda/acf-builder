/**
 * Craft guardrails (knowledge/14-craft.md) applied in code after generation, because the model
 * ignores them often: it puts `pad: xl` on most sections (big empty bands) and lets every image
 * take the site's mask (the same arch/pill on every photo).
 */
import type { DesignSpec } from "@acfb/design-spec";

type Page = DesignSpec["pages"][number];
type Composed = { role: string; pad: string; nodes: { type: string; radius?: string; variant?: string }[] };

/** Roles that may keep `xl` padding (one per page). */
const BREATHING = ["action", "intro", "story", "reassurance"];
/** Max images per page that use the signature mask; the rest get quiet corners. */
const MASKED_PER_PAGE = 2;

export function applyRhythm(page: Page): { page: Page; padFixed: number; masksFixed: number } {
  let padFixed = 0;
  let masksFixed = 0;
  const composed = page.sections.filter((s) => s.type === "composed").map((s) => s.fields as unknown as Composed);

  // Spacing: keep one xl (prefer a breathing role, else the last one), the rest become lg.
  const xl = composed.filter((f) => f.pad === "xl");
  if (xl.length > 1) {
    const keep = xl.find((f) => BREATHING.includes(f.role)) ?? xl[xl.length - 1]!;
    for (const f of xl) if (f !== keep) { f.pad = "lg"; padFixed++; }
  }

  // Image shape: the signature mask on the first MASKED_PER_PAGE images; full-bleed/scrim and explicit
  // none/circle stay as they are; everything else gets soft corners.
  let masked = 0;
  for (const f of composed) {
    for (const n of f.nodes) {
      if (n.type !== "image") continue;
      if (n.radius === "none" || n.radius === "circle" || n.variant === "scrim") continue;
      const signature = n.radius === undefined || n.radius === "mask" || n.radius === "pill";
      if (!signature) continue;
      if (masked < MASKED_PER_PAGE && f.role !== "gallery") { masked++; if (n.radius === undefined) n.radius = "mask"; continue; }
      n.radius = "soft";
      masksFixed++;
    }
  }
  return { page, padFixed, masksFixed };
}
