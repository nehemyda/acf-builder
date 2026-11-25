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

type InMsg = { type: "acfb:mode"; comment: boolean } | { type: "acfb:pins"; pins: Pin[] } | { type: "acfb:focus"; sectionId: string };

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
      else if (m?.type === "acfb:focus") document.querySelector(`[data-section-id="${CSS.escape(m.sectionId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    };

    const onClick = (e: MouseEvent) => {
      // Clicks on pins select / move them; they never start a new comment.
      if ((e.target as HTMLElement).closest(".acfb-pin")) {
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
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      style.remove();
    };
  }, [pageSlug]);
  return null;
}
