/**
 * A screenshot for every design comment: the spot the reviewer pinned, on the device view they
 * used, with the pin (and any drawing) marked — so the team and the AI see exactly where.
 *
 * Rendered by the same /render route the preview uses (signed key), at the comment's viewport
 * width; a full-width band of the page around the pin is captured. Taken again when a pin moves.
 */
import { chromium } from "playwright";
import { signPreviewToken } from "@acfb/shared/sign";
import { assets, db, designComments, designs, eq, projects } from "@acfb/db";
import { putObject } from "./storage";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

export async function shootComment({ commentId }: { commentId: string }): Promise<{ ok: boolean; skipped?: string }> {
  const c = await db.query.designComments.findFirst({ where: eq(designComments.id, commentId) });
  if (!c || c.deletedAt) return { ok: false, skipped: "Comment not found" };
  if (!c.anchor) return { ok: false, skipped: "No pin" };
  // Already taken for this exact pin position (retries, duplicate triggers).
  const a = c.anchor;
  if (c.screenshot?.anchor && c.screenshot.anchor.xPct === a.xPct && c.screenshot.anchor.yPct === a.yPct && c.screenshot.anchor.viewport === a.viewport) {
    return { ok: true, skipped: "Up to date" };
  }
  const d = await db.query.designs.findFirst({ where: eq(designs.id, c.designId) });
  const project = await db.query.projects.findFirst({ where: eq(projects.id, c.projectId) });
  if (!d?.spec || !project) return { ok: false, skipped: "Design not found" };

  const width = a.viewport;
  const viewportH = width < 640 ? 812 : 900;
  const bandH = width < 640 ? 640 : 560;
  const n = await commentNumber(c.designId, c.id);
  const token = signPreviewToken(c.projectId, 10 * 60);
  const browser = await chromium.launch();
  let png: Buffer;
  let clip: { x: number; y: number; width: number; height: number };
  let pinAt = { x: 0, y: 0 };
  try {
    const page = await browser.newPage({ viewport: { width, height: viewportH }, deviceScaleFactor: 1 });
    await page.goto(`${APP_URL}/render/${c.designId}/${c.pageSlug}?k=${encodeURIComponent(token)}`, { waitUntil: "networkidle", timeout: 45_000 });
    await page.evaluate(() => document.fonts.ready);
    // Dev-only overlays (Next.js dev tools badge) must not show up in the screenshot.
    await page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
    // Mark the pin (and drawing) exactly like the review screen does, then measure where it is.
    const at = await page.evaluate(
      ({ sectionId, xPct, yPct, n, drawing }) => {
        const host = (sectionId && document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(sectionId)}"]`)) || document.body;
        const r = host.getBoundingClientRect();
        const top = r.top + window.scrollY;
        const left = r.left + window.scrollX;
        const x = left + (xPct / 100) * r.width;
        const y = top + (yPct / 100) * r.height;
        // Vertical extent of the drawing (so the screenshot can include it as well as the pin).
        let minY = y;
        let maxY = y;
        for (const s of (drawing?.strokes ?? []) as { points: [number, number][] }[]) {
          for (const [, py] of s.points) {
            const dy = top + (py / 100) * r.height;
            minY = Math.min(minY, dy);
            maxY = Math.max(maxY, dy);
          }
        }
        if (drawing?.strokes?.length) {
          const ns = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(ns, "svg");
          svg.setAttribute("viewBox", "0 0 100 100");
          svg.setAttribute("preserveAspectRatio", "none");
          Object.assign(svg.style, { position: "absolute", left: `${left}px`, top: `${top}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: "9998", pointerEvents: "none", overflow: "visible" });
          for (const s of drawing.strokes as { tool: string; color: string; points: [number, number][] }[]) {
            const p = document.createElementNS(ns, "path");
            p.setAttribute("d", s.points.map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join(" "));
            p.setAttribute("fill", "none");
            p.setAttribute("stroke", s.color);
            p.setAttribute("stroke-width", s.tool === "highlighter" ? "16" : "3");
            p.setAttribute("stroke-opacity", s.tool === "highlighter" ? "0.35" : "1");
            p.setAttribute("stroke-linecap", "round");
            p.setAttribute("stroke-linejoin", "round");
            p.setAttribute("vector-effect", "non-scaling-stroke");
            svg.appendChild(p);
          }
          document.body.appendChild(svg);
        }
        const ring = document.createElement("div");
        Object.assign(ring.style, {
          position: "absolute", left: `${x - 22}px`, top: `${y - 22}px`, width: "44px", height: "44px", borderRadius: "999px",
          border: "3px solid #e5484d", boxShadow: "0 0 0 6px rgba(229,72,77,.25)", zIndex: "9999", pointerEvents: "none",
        });
        const pin = document.createElement("div");
        Object.assign(pin.style, {
          position: "absolute", left: `${x - 15}px`, top: `${y - 15}px`, width: "30px", height: "30px", borderRadius: "999px 999px 999px 0",
          background: "#e5484d", color: "#fff", font: "600 14px/30px system-ui", textAlign: "center", transform: "rotate(-45deg)",
          boxShadow: "0 2px 8px rgba(0,0,0,.4)", zIndex: "10000", pointerEvents: "none",
        });
        pin.innerHTML = `<span style="display:inline-block;transform:rotate(45deg)">${n}</span>`;
        document.body.append(ring, pin);
        return { x, y, minY, maxY, docH: document.documentElement.scrollHeight };
      },
      { sectionId: c.sectionId, xPct: a.xPct, yPct: a.yPct, n, drawing: c.drawing },
    );
    // A full-width band around the pin — grown to include the drawing (up to 1100px) — kept inside the page.
    const pad = 80;
    const wanted = Math.max(bandH, at.maxY - at.minY + pad * 2);
    const h = Math.min(wanted, 1100, at.docH);
    const centre = wanted <= 1100 ? (at.minY + at.maxY) / 2 : at.y;
    const y = Math.max(0, Math.min(centre - h / 2, at.docH - h));
    clip = { x: 0, y: Math.round(y), width, height: Math.round(h) };
    pinAt = { x: at.x, y: at.y };
    png = await page.screenshot({ type: "jpeg", quality: 82, fullPage: true, clip });
  } finally {
    await browser.close();
  }

  const key = `org/${project.organizationId}/projects/${project.id}/comments/shot-${c.id}-${Date.now()}.jpg`;
  await putObject(key, png, "image/jpeg");
  const [row] = await db
    .insert(assets)
    .values({
      organizationId: project.organizationId,
      projectId: project.id,
      kind: "generated",
      tag: "comment-shot",
      fileName: `comment-${n}-${c.pageSlug}-${width}.jpg`,
      storageKey: key,
      mime: "image/jpeg",
      bytes: png.byteLength,
      width: clip.width,
      height: clip.height,
      sourceMeta: { commentId: c.id },
    })
    .returning({ id: assets.id });
  // Only if the pin hasn't moved again meanwhile (a newer shot will follow).
  const now = await db.query.designComments.findFirst({ where: eq(designComments.id, c.id) });
  if (now?.anchor && now.anchor.xPct === a.xPct && now.anchor.yPct === a.yPct) {
    await db
      .update(designComments)
      .set({
        screenshot: {
          assetId: row!.id,
          width: clip.width,
          height: clip.height,
          pin: { x: Math.round(pinAt.x), y: Math.round(pinAt.y - clip.y) },
          anchor: a,
          takenAt: new Date().toISOString(),
        },
      })
      .where(eq(designComments.id, c.id));
  }
  return { ok: true };
}

/** The comment's number as shown on the review screen (order of comments on the design). */
async function commentNumber(designId: string, commentId: string): Promise<number> {
  const all = await db.query.designComments.findMany({ where: eq(designComments.designId, designId), orderBy: (t, { asc }) => [asc(t.createdAt)] });
  const visible = all.filter((x) => !x.deletedAt);
  const i = visible.findIndex((x) => x.id === commentId);
  return i >= 0 ? i + 1 : visible.length + 1;
}
