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
}

type InMsg = { type: "acfb:mode"; comment: boolean } | { type: "acfb:pins"; pins: Pin[] } | { type: "acfb:focus"; sectionId: string };

/**
 * Runs inside the preview iframe. Talks to the parent preview page via postMessage:
 *  - parent → iframe: comment mode on/off, pins to draw, section to scroll to
 *  - iframe → parent: current page, click position for a new comment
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
        background:#2b4eff; color:#fff; font:600 12px/26px system-ui; text-align:center; box-shadow:0 2px 8px rgba(0,0,0,.35);
        transform:rotate(-45deg); pointer-events:auto; cursor:pointer; }
      .acfb-pin span { display:inline-block; transform:rotate(45deg); }
      .acfb-pin.resolved { background:#9aa3ad; }
      .acfb-pin.active { background:#e8505b; box-shadow:0 0 0 4px rgba(232,80,91,.35); }
    `;
    document.head.appendChild(style);

    const drawPins = (pins: Pin[]) => {
      document.querySelectorAll(".acfb-pin").forEach((el) => el.remove());
      for (const p of pins) {
        const host = (p.sectionId && document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(p.sectionId)}"]`)) || document.body;
        if (getComputedStyle(host).position === "static") host.style.position = "relative";
        const el = document.createElement("div");
        el.className = `acfb-pin${p.resolved ? " resolved" : ""}${p.active ? " active" : ""}`;
        el.style.left = `${p.xPct}%`;
        el.style.top = `${p.yPct}%`;
        el.innerHTML = `<span>${p.n}</span>`;
        el.title = `Comment ${p.n}`;
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          post({ type: "acfb:pin-click", id: p.id });
        });
        host.appendChild(el);
      }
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
      });
    };

    window.addEventListener("message", onMessage);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("click", onClick, true);
      style.remove();
    };
  }, [pageSlug]);
  return null;
}
