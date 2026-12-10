"use client";

import { useEffect } from "react";

export interface Pin {
  id: string;
  n: number;
  sectionId: string | null;
  xPct: number;
  yPct: number;
  resolved: boolean;
  active?: boolean;
  /** markup.io-style priority → pin colour. */
  priority?: "none" | "low" | "medium" | "high";
  /** The viewer may drag this pin to a new spot. */
  canMove?: boolean;
}

export interface DrawingMsg {
  key: string;
  sectionId: string | null;
  strokes: { tool: "pen" | "highlighter"; color: string; points: [number, number][] }[];
}

type InMsg =
  | { type: "acfb:mode"; comment: boolean }
  | { type: "acfb:pins"; pins: Pin[] }
  /** Scroll to a section — to the pin's exact spot when xPct/yPct are given. */
  | { type: "acfb:focus"; sectionId: string; xPct?: number; yPct?: number }
  | { type: "acfb:drawings"; drawings: DrawingMsg[] }
  /** Drawing on the new comment's section: on/off, tool and colour. */
  | { type: "acfb:draw"; on: boolean; sectionId: string | null; tool: "pen" | "highlighter"; color: string }
  /** Instant screenshot of a pinned spot (shown in the comment box before posting). */
  | { type: "acfb:capture"; reqId: string; sectionId: string | null; xPct: number; yPct: number; n: number };

/**
 * Captures the pin's section as it looks right now (review pins left out, drawings kept), crops a
 * band around the pin like the server screenshots do, and marks the pin. Runs in this frame
 * because the design lives here; the result goes back to the review screen as a JPEG data URL.
 */
/**
 * The design's web fonts as @font-face rules with the font files inlined (data: URLs): a DOM
 * screenshot is drawn as an image, which can't download fonts itself. Only the Latin subsets.
 * Built once per page, in the background, so captures stay instant.
 */
let fontCss: Promise<string> | null = null;
function embeddedFonts(): Promise<string> {
  fontCss ??= (async () => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]')];
    let css = "";
    for (const l of links) css += await (await fetch(l.href)).text();
    // Keep only "/* latin */" blocks (Google lists one block per subset).
    const blocks = css.split(/(?=\/\* [a-z-]+ \*\/)/).filter((b) => b.startsWith("/* latin */"));
    const out: string[] = [];
    for (const b of blocks) {
      const url = /url\((https:[^)]+)\)/.exec(b)?.[1];
      if (!url) continue;
      const buf = await (await fetch(url)).blob();
      const data = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.readAsDataURL(buf);
      });
      out.push(b.replace(url, data));
    }
    return out.join("\n");
  })().catch(() => "");
  return fontCss;
}

/** First painted background colour at or above an element (sections often inherit the page's). */
function backgroundOf(el: HTMLElement | null): string {
  for (let e = el; e; e = e.parentElement) {
    const bg = getComputedStyle(e).backgroundColor;
    if (bg && bg !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(bg)) return bg;
  }
  return "#ffffff";
}

async function captureSpot(m: { sectionId: string | null; xPct: number; yPct: number; n: number }) {
  const [{ domToCanvas }, cssText] = await Promise.all([import("modern-screenshot"), embeddedFonts()]);
  const host = (m.sectionId && document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(m.sectionId)}"]`)) || document.body;
  const rect = host.getBoundingClientRect();
  const width = Math.round(rect.width);
  // The review screen's hover outline / crosshair must not end up in the screenshot.
  const root = document.documentElement;
  const hadMode = root.classList.contains("acfb-commenting");
  root.classList.remove("acfb-commenting");
  let full: HTMLCanvasElement;
  try {
    full = await domToCanvas(host, {
      scale: 1,
      backgroundColor: backgroundOf(host),
      font: cssText ? { cssText } : undefined,
      filter: (node) => !(node instanceof Element && node.classList.contains("acfb-pin")),
    });
  } finally {
    if (hadMode) root.classList.add("acfb-commenting");
  }
  const px = (m.xPct / 100) * full.width;
  const py = (m.yPct / 100) * full.height;
  // Band around the pin (whole section when it's short), like the server screenshot.
  const band = window.innerWidth < 640 ? 640 : 560;
  const h = Math.min(full.height, band);
  const y0 = Math.max(0, Math.min(py - h * 0.45, full.height - h));
  const out = document.createElement("canvas");
  out.width = full.width;
  out.height = Math.round(h);
  const g = out.getContext("2d")!;
  g.drawImage(full, 0, y0, full.width, h, 0, 0, full.width, h);
  // The red numbered pin (same look as the server screenshot).
  const x = px;
  const y = py - y0;
  g.beginPath();
  g.arc(x, y, 22, 0, Math.PI * 2);
  g.lineWidth = 3;
  g.strokeStyle = "#e5484d";
  g.stroke();
  g.beginPath();
  g.arc(x, y, 26, 0, Math.PI * 2);
  g.lineWidth = 6;
  g.strokeStyle = "rgba(229,72,77,.25)";
  g.stroke();
  g.save();
  g.translate(x, y);
  g.rotate(-Math.PI / 4);
  g.fillStyle = "#e5484d";
  g.beginPath();
  g.moveTo(-15, 15);
  g.arcTo(-15, -15, 15, -15, 15);
  g.arcTo(15, -15, 15, 15, 15);
  g.arcTo(15, 15, -15, 15, 15);
  g.lineTo(-15, 15);
  g.fill();
  g.restore();
  g.fillStyle = "#fff";
  g.font = "600 14px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(m.n), x, y + 1);
  return { dataUrl: out.toDataURL("image/jpeg", 0.82), width: out.width || width, height: out.height, pin: { x: Math.round(x), y: Math.round(y) } };
}

const PRIORITY_COLOR: Record<string, string> = { high: "#e5484d", medium: "#f59e0b", low: "#30a46c", none: "#2b4eff" };

/**
 * Runs inside the preview iframe. Talks to the parent preview page via postMessage:
 *  - parent → iframe: comment mode on/off, pins to draw, section to scroll to
 *  - iframe → parent: current page, click position for a new comment (and where it is on screen,
 *    so the comment box can sit next to the pin), pin clicks, pins dragged to a new spot
 */
export function PreviewBridge({ pageSlug }: { pageSlug: string }) {
  useEffect(() => {
    // Comment mode lives on <html> (the class that also draws the crosshair/outline), not in this
    // closure: React may run this effect twice, and the second run must not forget the mode.
    const isCommenting = () => document.documentElement.classList.contains("acfb-commenting");
    const post = (msg: unknown) => window.parent?.postMessage(msg, window.location.origin);
    post({ type: "acfb:page", slug: pageSlug });
    // Prepare fonts for instant comment screenshots (only in the review screen, which embeds this frame).
    if (window.parent !== window) void embeddedFonts();

    const style = document.createElement("style");
    style.textContent = `
      .acfb-commenting, .acfb-commenting * { cursor: crosshair !important; }
      .acfb-commenting [data-section-id]:hover { outline: 2px dashed #2b4eff; outline-offset: -2px; }
      .acfb-pin { position:absolute; z-index:60; width:26px; height:26px; margin:-13px 0 0 -13px; border-radius:999px 999px 999px 0;
        background:var(--pin, #2b4eff); color:#fff; font:600 12px/26px system-ui; text-align:center; box-shadow:0 2px 8px rgba(0,0,0,.35);
        transform:rotate(-45deg); pointer-events:auto; cursor:pointer !important; touch-action:none; user-select:none; }
      .acfb-pin span { display:inline-block; transform:rotate(45deg); }
      .acfb-pin.movable { cursor:grab !important; }
      .acfb-pin.dragging { cursor:grabbing !important; opacity:.85; box-shadow:0 6px 16px rgba(0,0,0,.4); }
      .acfb-pin.resolved { --pin:#9aa3ad !important; }
      .acfb-pin.active { box-shadow:0 0 0 4px rgba(43,78,255,.35), 0 2px 8px rgba(0,0,0,.35); }
      .acfb-draw { position:absolute; inset:0; width:100%; height:100%; z-index:55; pointer-events:none; overflow:visible; }
      .acfb-draw.drawing { pointer-events:auto; cursor:crosshair !important; }
      .acfb-draw path { fill:none; stroke-linecap:round; stroke-linejoin:round; vector-effect:non-scaling-stroke; }
      .acfb-drawing-on [data-section-id]:hover { outline:none !important; }
      .acfb-pin.new { box-shadow:0 0 0 4px rgba(43,78,255,.35), 0 2px 8px rgba(0,0,0,.35); }
    `;
    document.head.appendChild(style);

    /** Where a point is, as % of the section under it (pins stick to their section). */
    const placeAt = (clientX: number, clientY: number, exclude?: HTMLElement) => {
      if (exclude) exclude.style.visibility = "hidden";
      const under = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      if (exclude) exclude.style.visibility = "";
      const target = under?.closest<HTMLElement>("[data-section-id]") ?? null;
      const box = (target ?? document.body).getBoundingClientRect();
      return {
        sectionId: target?.dataset.sectionId ?? null,
        xPct: Math.min(100, Math.max(0, Math.round(((clientX - box.left) / box.width) * 1000) / 10)),
        yPct: Math.min(100, Math.max(0, Math.round(((clientY - box.top) / box.height) * 1000) / 10)),
      };
    };

    /** The new (unsaved) pin's screen position, so the parent can keep the comment box next to it. */
    const reportAnchor = () => {
      const el = document.querySelector<HTMLElement>('.acfb-pin[data-id="new"]');
      if (!el) return;
      const r = el.getBoundingClientRect();
      post({ type: "acfb:anchor", x: r.left + r.width / 2, y: r.top + r.height / 2 });
    };

    let drag: { el: HTMLElement; id: string; startX: number; startY: number; moved: boolean } | null = null;

    const drawPins = (pins: Pin[]) => {
      document.querySelectorAll(".acfb-pin").forEach((el) => el.remove());
      for (const p of pins) {
        const host = (p.sectionId && document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(p.sectionId)}"]`)) || document.body;
        if (getComputedStyle(host).position === "static") host.style.position = "relative";
        const el = document.createElement("div");
        el.className = `acfb-pin${p.resolved ? " resolved" : ""}${p.active ? " active" : ""}${p.canMove ? " movable" : ""}${p.id === "new" ? " new" : ""}`;
        el.dataset.id = p.id;
        el.style.setProperty("--pin", PRIORITY_COLOR[p.priority ?? "none"] ?? PRIORITY_COLOR.none!);
        el.style.left = `${p.xPct}%`;
        el.style.top = `${p.yPct}%`;
        el.innerHTML = `<span>${p.n}</span>`;
        el.title = p.canMove ? `Comment ${p.n} — drag to move` : `Comment ${p.n}`;
        if (p.id !== "new") {
          el.addEventListener("pointerdown", (e) => {
            e.stopPropagation();
            e.preventDefault();
            drag = { el, id: p.id, startX: e.clientX, startY: e.clientY, moved: false };
            if (p.canMove) el.setPointerCapture(e.pointerId);
          });
        }
        host.appendChild(el);
      }
      reportAnchor();
    };

    /* ---------- Drawing (pen / highlighter) on a section ---------- */
    let draw: { on: boolean; sectionId: string | null; tool: "pen" | "highlighter"; color: string } = { on: false, sectionId: null, tool: "pen", color: "#e5484d" };
    let stroke: { svg: SVGSVGElement; path: SVGPathElement; points: [number, number][] } | null = null;
    const hostFor = (sectionId: string | null) =>
      (sectionId && document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(sectionId)}"]`)) || document.body;
    const svgNS = "http://www.w3.org/2000/svg";
    const pathD = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
    const styleStroke = (path: SVGPathElement, tool: string, color: string) => {
      path.setAttribute("stroke", color);
      path.setAttribute("stroke-width", tool === "highlighter" ? "16" : "3");
      path.setAttribute("stroke-opacity", tool === "highlighter" ? "0.35" : "1");
    };
    const overlay = (host: HTMLElement, key: string) => {
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("class", "acfb-draw");
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.dataset.key = key;
      host.appendChild(svg);
      return svg;
    };
    const drawDrawings = (list: DrawingMsg[]) => {
      document.querySelectorAll(".acfb-draw").forEach((el) => el.remove());
      for (const d of list) {
        const svg = overlay(hostFor(d.sectionId), d.key);
        for (const s of d.strokes) {
          const path = document.createElementNS(svgNS, "path");
          path.setAttribute("d", pathD(s.points));
          styleStroke(path, s.tool, s.color);
          svg.appendChild(path);
        }
      }
      applyDrawMode();
      // A stroke being drawn right now moves onto the redrawn layer (the parent re-sends drawings often).
      if (stroke) {
        const svg = document.querySelector<SVGSVGElement>('.acfb-draw[data-key="new"]') ?? overlay(hostFor(draw.sectionId), "new");
        svg.appendChild(stroke.path);
        stroke.svg = svg;
      }
    };
    const applyDrawMode = () => {
      document.documentElement.classList.toggle("acfb-drawing-on", draw.on);
      let svg = document.querySelector<SVGSVGElement>('.acfb-draw[data-key="new"]');
      if (draw.on && !svg) svg = overlay(hostFor(draw.sectionId), "new");
      document.querySelectorAll(".acfb-draw").forEach((el) => el.classList.remove("drawing"));
      if (draw.on && svg) svg.classList.add("drawing");
    };
    const pctIn = (svg: SVGSVGElement, e: PointerEvent): [number, number] | null => {
      const r = svg.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const x = Math.round(((e.clientX - r.left) / r.width) * 1000) / 10;
      const y = Math.round(((e.clientY - r.top) / r.height) * 1000) / 10;
      return Number.isFinite(x) && Number.isFinite(y) ? [Math.min(105, Math.max(-5, x)), Math.min(105, Math.max(-5, y))] : null;
    };
    const onDrawDown = (e: PointerEvent) => {
      const svg = (e.target as Element).closest?.(".acfb-draw.drawing") as SVGSVGElement | null;
      if (!svg) return;
      e.preventDefault();
      e.stopPropagation();
      const path = document.createElementNS(svgNS, "path");
      styleStroke(path, draw.tool, draw.color);
      svg.appendChild(path);
      const first = pctIn(svg, e);
      if (!first) return;
      stroke = { svg, path, points: [first] };
      svg.setPointerCapture(e.pointerId);
    };
    const onDrawMove = (e: PointerEvent) => {
      if (!stroke) return;
      const p = pctIn(stroke.svg, e);
      if (!p) return;
      const last = stroke.points[stroke.points.length - 1]!;
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.25 || stroke.points.length >= 600) return;
      stroke.points.push(p);
      stroke.path.setAttribute("d", pathD(stroke.points));
    };
    const onDrawUp = () => {
      if (!stroke) return;
      const s = stroke;
      stroke = null;
      if (s.points.length < 2) {
        // A tap: make a small dot so it's visible.
        const [x, y] = s.points[0]!;
        s.points.push([x + 0.2, y + 0.2]);
      }
      post({ type: "acfb:stroke", sectionId: draw.sectionId, tool: draw.tool, color: draw.color, points: s.points });
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!drag || !drag.el.classList.contains("movable")) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
      drag.moved = true;
      drag.el.classList.add("dragging");
      // Follow the pointer inside the pin's current host.
      const host = drag.el.parentElement!.getBoundingClientRect();
      drag.el.style.left = `${((e.clientX - host.left) / host.width) * 100}%`;
      drag.el.style.top = `${((e.clientY - host.top) / host.height) * 100}%`;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      d.el.classList.remove("dragging");
      if (d.moved) post({ type: "acfb:pin-move", id: d.id, ...placeAt(e.clientX, e.clientY, d.el) });
      else post({ type: "acfb:pin-click", id: d.id });
    };

    const onMessage = (e: MessageEvent<InMsg>) => {
      if (e.origin !== window.location.origin) return;
      const m = e.data;
      if (m?.type === "acfb:mode") {
        document.documentElement.classList.toggle("acfb-commenting", m.comment);
      } else if (m?.type === "acfb:pins") drawPins(m.pins);
      else if (m?.type === "acfb:drawings") drawDrawings(m.drawings);
      else if (m?.type === "acfb:capture") {
        const t0 = performance.now();
        captureSpot(m)
          .then((r) => post({ type: "acfb:captured", reqId: m.reqId, ...r, ms: Math.round(performance.now() - t0) }))
          .catch((err) => post({ type: "acfb:captured", reqId: m.reqId, error: String((err as Error)?.message ?? err) }));
      } else if (m?.type === "acfb:draw") {
        draw = { on: m.on, sectionId: m.sectionId, tool: m.tool, color: m.color };
        applyDrawMode();
      }
      else if (m?.type === "acfb:focus") {
        const host = document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(m.sectionId)}"]`);
        if (host && typeof m.yPct === "number") {
          const r = host.getBoundingClientRect();
          const y = window.scrollY + r.top + (m.yPct / 100) * r.height;
          window.scrollTo({ top: Math.max(0, y - window.innerHeight / 2), behavior: "smooth" });
        } else host?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };

    const onClick = (e: MouseEvent) => {
      // Clicks on pins select / move them; they never start a new comment.
      if ((e.target as HTMLElement).closest(".acfb-pin")) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // While drawing, clicks belong to the pen.
      if (draw.on) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!isCommenting()) return;
      e.preventDefault();
      e.stopPropagation();
      const target = (e.target as HTMLElement).closest<HTMLElement>("[data-section-id]");
      const box = (target ?? document.body).getBoundingClientRect();
      post({
        type: "acfb:place",
        sectionId: target?.dataset.sectionId ?? null,
        sectionType: target?.dataset.sectionType ?? null,
        xPct: Math.round(((e.clientX - box.left) / box.width) * 1000) / 10,
        yPct: Math.round(((e.clientY - box.top) / box.height) * 1000) / 10,
        viewport: window.innerWidth,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };

    const onScroll = () => reportAnchor();

    window.addEventListener("message", onMessage);
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointerdown", onDrawDown, true);
    document.addEventListener("pointermove", onDrawMove);
    document.addEventListener("pointerup", onDrawUp);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointerdown", onDrawDown, true);
      document.removeEventListener("pointermove", onDrawMove);
      document.removeEventListener("pointerup", onDrawUp);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      style.remove();
    };
  }, [pageSlug]);
  return null;
}
