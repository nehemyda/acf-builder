/**
 * Which preview device a design comment was made on, from the width of the design frame when the
 * pin was placed (design_comments.anchor.viewport). Preview widths: desktop 1440, tablet 768, mobile 375.
 */
export type Device = "desktop" | "tablet" | "mobile";

export const DEVICE_LABELS: Record<Device, string> = { desktop: "Desktop", tablet: "Tablet", mobile: "Mobile" };

export function deviceForViewport(viewport: number | null | undefined): Device {
  if (!viewport) return "desktop";
  if (viewport < 640) return "mobile";
  if (viewport < 1024) return "tablet";
  return "desktop";
}

/** How a comment is described to the AI that applies it. */
export function deviceNote(viewport: number | null | undefined): string {
  const d = deviceForViewport(viewport);
  if (d === "desktop") return "Seen on desktop (1440px wide).";
  return `Seen on ${d} (${viewport}px wide): fix how it looks at this screen size and keep the other sizes as they are unless the comment says otherwise.`;
}
