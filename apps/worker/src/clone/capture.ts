/**
 * "Keep my current website design" (CC form site.mode = clone): read the client's live site with a
 * real browser and turn it into a SiteReference — colours, fonts, spacing, and per page the section
 * blocks (screenshot + outline). The design engine rebuilds each block with our composed sections
 * and writes new copy (packages/ai/src/engine/generate.ts, opts.reference). Photos from the site are
 * imported as project assets so the clone keeps them.
 */
import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { assets, db } from "@acfb/db";
import type { Photo, SiteReference } from "@acfb/ai";
import { putObject } from "../storage";

const VIEW = { width: 1440, height: 900 };
const MAX_BLOCKS = 10;
const MAX_PHOTOS = 24;

/** Words that identify a page on the source site, per our page slug. */
const SYNONYMS: Record<string, string[]> = {
  about: ["about", "our-story", "story", "who-we-are", "company", "history"],
  services: ["services", "service", "what-we-do", "treatments", "solutions", "practice"],
  treatments: ["treatments", "services", "menu", "spa-menu"],
  "practice-areas": ["practice", "areas", "services"],
  team: ["team", "staff", "people", "doctors", "therapists", "our-team", "meet"],
  attorneys: ["attorneys", "lawyers", "team", "people"],
  contact: ["contact", "book", "appointment", "location", "find-us", "estimate"],
  menu: ["menu", "food", "drinks"],
  gallery: ["gallery", "photos", "portfolio"],
  projects: ["projects", "portfolio", "gallery", "work"],
  reviews: ["reviews", "testimonials"],
  "service-areas": ["areas", "service-area", "locations", "cities", "coverage"],
  packages: ["packages", "gift", "rituals"],
  faq: ["faq", "questions"],
  events: ["events", "private", "catering"],
  programs: ["programs", "causes", "cause", "what-we-do", "projects"],
  "get-involved": ["volunt", "get-involved", "involved", "join", "help"],
  donate: ["donate", "donation", "give", "giving"],
};

export interface CapturedPhoto {
  pageSlug: string;
  block: number;
  url: string;
  alt: string;
}

export interface CaptureResult {
  reference: SiteReference;
  photos: CapturedPhoto[];
}

const PREP_CSS = `*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
[data-aos],[class*="wow"],[class*="animate"],[class*="reveal"]{opacity:1!important;transform:none!important;visibility:visible!important}`;

async function prepare(page: Page) {
  await page.addStyleTag({ content: PREP_CSS }).catch(() => undefined);
  // Smooth-scroll libraries (GSAP ScrollSmoother, Locomotive, Lenis…) pin the whole page in a fixed,
  // viewport-high wrapper and move the content with transforms: the document looks empty to us.
  // Stop them and put the content back in normal flow.
  await page.evaluate(() => {
    const w = window as unknown as Record<string, { get?: () => { kill?: () => void } | undefined; refresh?: () => void } | undefined>;
    try {
      w.ScrollSmoother?.get?.()?.kill?.();
    } catch {}
    const unpin = (el: HTMLElement) => {
      el.style.setProperty("position", "static", "important");
      el.style.setProperty("height", "auto", "important");
      el.style.setProperty("overflow", "visible", "important");
      el.style.setProperty("transform", "none", "important");
      el.style.setProperty("inset", "auto", "important");
    };
    document.querySelectorAll<HTMLElement>("#smooth-wrapper,#smooth-content,.smooth-wrapper,.smooth-content,[data-scroll-container],[data-lenis-content]").forEach(unpin);
    const vh = window.innerHeight;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const s = getComputedStyle(el);
      if (s.position !== "fixed" || Math.abs(el.getBoundingClientRect().height - vh) > 4) continue;
      // A fixed, viewport-high box whose content is much taller is a scroll container, not an overlay.
      if (Array.from(el.children).some((c) => (c as HTMLElement).scrollHeight > vh * 1.5)) {
        unpin(el);
        Array.from(el.children).forEach((c) => unpin(c as HTMLElement));
      }
    }
    for (const el of [document.documentElement, document.body]) {
      el.style.setProperty("overflow", "visible", "important");
      el.style.setProperty("height", "auto", "important");
    }
    try {
      w.ScrollTrigger?.refresh?.();
    } catch {}
  });
  // Scroll through to trigger lazy images, then back to the top.
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 700) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(600);
  // Cookie banners and chat widgets cover sections in screenshots.
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const s = getComputedStyle(el);
      if ((s.position === "fixed" || s.position === "sticky") && el.getBoundingClientRect().height < 400 && !el.closest("header")) el.style.display = "none";
    }
  });
}

/** Browser-side: section blocks of the page (header, nav and footer excluded). */
function findBlocks(max: number) {
  const W = window.innerWidth;
  const hex = (c: string) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a] = m[1]!.split(",").map((x) => parseFloat(x));
    if (a !== undefined && a < 0.5) return null;
    return `#${[r, g, b].map((v) => Math.round(v!).toString(16).padStart(2, "0")).join("")}`;
  };
  const bgOf = (el: Element | null): string => {
    for (let e = el; e; e = e.parentElement) {
      const h = hex(getComputedStyle(e).backgroundColor);
      if (h) return h;
    }
    return "#ffffff";
  };
  const big = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    // Fixed boxes are overlays (search, off-canvas menus, popups), not page sections.
    return r.width >= W * 0.75 && r.height >= 90 && s.display !== "none" && s.visibility !== "hidden" && s.position !== "fixed";
  };
  const chrome = (el: Element, i: number, n: number) =>
    el.matches("header,footer,nav,[role=banner],[role=contentinfo],[role=navigation]") ||
    (i === 0 && el.getBoundingClientRect().height < 260 && !!el.querySelector("nav,ul a")) ||
    (i === n - 1 && /©|copyright|all rights reserved/i.test(el.textContent ?? ""));

  // Walk down page wrappers (page-wrapper › smooth-wrapper › smooth-content…) to the element whose
  // children are the sections: follow a child that holds nearly all of the visible height.
  const h = (el: Element) => el.getBoundingClientRect().height;
  let root: Element = document.querySelector("main") ?? document.body;
  for (let i = 0; i < 10; i++) {
    const kids = Array.from(root.children).filter(big);
    const total = kids.reduce((n, k) => n + h(k), 0);
    const top = kids.reduce<Element | undefined>((m, k) => (!m || h(k) > h(m) ? k : m), undefined);
    if (top && (kids.length === 1 || h(top) >= total * 0.8) && Array.from(top.children).filter(big).length >= 1) root = top;
    else break;
  }
  let kids = Array.from(root.children).filter(big);
  kids = kids.filter((k, i) => !chrome(k, i, kids.length));
  // Split very tall wrappers into their own big children.
  const out: Element[] = [];
  for (const k of kids) {
    const inner = Array.from(k.children).filter(big);
    if (k.getBoundingClientRect().height > 1800 && inner.length >= 2) out.push(...inner);
    else out.push(k);
  }
  return out.slice(0, max).map((el, index) => {
    const r = el.getBoundingClientRect();
    const heads = Array.from(el.querySelectorAll("h1,h2,h3,h4"))
      .map((h) => (h.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .slice(0, 4)
      .map((t) => t.slice(0, 80));
    const words = (el.textContent ?? "").split(/\s+/).filter((w) => w.length > 1).length;
    const buttons = Array.from(el.querySelectorAll("a,button"))
      .filter((a) => {
        const s = getComputedStyle(a);
        return hex(s.backgroundColor) !== null || parseFloat(s.borderWidth) > 0;
      })
      .map((a) => (a.textContent ?? "").trim())
      .filter((t) => t && t.length < 40)
      .slice(0, 4);
    const imgs = Array.from(el.querySelectorAll("img")).filter((i) => i.getBoundingClientRect().width > 120);
    const bgImage = /url\(/.test(getComputedStyle(el).backgroundImage) || !!Array.from(el.querySelectorAll<HTMLElement>("*")).find((c) => /url\(/.test(getComputedStyle(c).backgroundImage) && c.getBoundingClientRect().width > W * 0.5);
    const pad = parseFloat(getComputedStyle(el).paddingTop) || parseFloat(getComputedStyle(el.firstElementChild ?? el).paddingTop) || 0;
    const photos = [
      ...imgs.filter((i) => i.naturalWidth >= 400).map((i) => ({ url: i.currentSrc || i.src, alt: i.alt || "" })),
      ...Array.from(el.querySelectorAll<HTMLElement>("*"))
        .concat([el as HTMLElement])
        .map((c) => ({ c, m: getComputedStyle(c).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/) }))
        .filter((x) => x.m && x.c.getBoundingClientRect().width > 400)
        .map((x) => ({ url: new URL(x.m![1]!, location.href).href, alt: "" })),
    ].slice(0, 4);
    return {
      index,
      top: r.top + window.scrollY,
      height: r.height,
      bg: bgOf(el),
      pad,
      outline: [
        heads.length ? `headings: ${heads.map((h) => `"${h}"`).join(" / ")}` : "no headings",
        `~${words} words`,
        `${imgs.length} images${bgImage ? " + background image" : ""}`,
        buttons.length ? `buttons: ${buttons.map((b) => `"${b}"`).join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("; "),
      photos,
    };
  });
}

/** Browser-side: site-wide style facts. */
function findStyle() {
  const hex = (c: string) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a] = m[1]!.split(",").map((x) => parseFloat(x));
    if (a !== undefined && a < 0.5) return null;
    return `#${[r, g, b].map((v) => Math.round(v!).toString(16).padStart(2, "0")).join("")}`;
  };
  const lum = (h: string) => {
    const n = parseInt(h.slice(1), 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  };
  const most = (xs: (string | null)[], skip: string[] = []) => {
    const m = new Map<string, number>();
    for (const x of xs) if (x && !skip.includes(x)) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  };
  const median = (xs: number[]) => (xs.length ? xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : 0);
  const family = (el: Element | null) => (el ? getComputedStyle(el).fontFamily.split(",")[0]!.replace(/["']/g, "").trim() : "");

  const background = hex(getComputedStyle(document.body).backgroundColor) ?? hex(getComputedStyle(document.documentElement).backgroundColor) ?? "#ffffff";
  const paras = Array.from(document.querySelectorAll("p")).filter((p) => (p.textContent ?? "").length > 40);
  const text = most(paras.map((p) => hex(getComputedStyle(p).color)))[0] ?? hex(getComputedStyle(document.body).color) ?? "#222222";
  const h = document.querySelector("h1") ?? document.querySelector("h2");
  const hs = h ? getComputedStyle(h) : null;

  const btns = Array.from(document.querySelectorAll("a,button,input[type=submit]")).filter((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 60 && r.height > 28 && r.width * r.height < 60000;
  });
  const btnBgs = most(btns.map((b) => hex(getComputedStyle(b).backgroundColor)), [background]);
  const linkColors = most(Array.from(document.querySelectorAll("main a, body a")).map((a) => hex(getComputedStyle(a).color)), [text]);
  const sectionBgs = Array.from(document.querySelectorAll("section, main > div, body > div > div")).map((s) => hex(getComputedStyle(s).backgroundColor));
  const darks = most(sectionBgs.filter((x): x is string => !!x && lum(x) < 0.25), [background]);
  const lights = most(sectionBgs.filter((x): x is string => !!x && lum(x) > 0.85), [background]);

  const imgRadius = median(
    Array.from(document.querySelectorAll("img"))
      .filter((i) => i.getBoundingClientRect().width > 200)
      .map((i) => Math.max(parseFloat(getComputedStyle(i).borderTopLeftRadius) || 0, parseFloat(getComputedStyle(i.parentElement ?? i).borderTopLeftRadius) || 0)),
  );
  const btnRadius = median(btns.filter((b) => hex(getComputedStyle(b).backgroundColor)).map((b) => parseFloat(getComputedStyle(b).borderTopLeftRadius) || 0));

  return {
    background,
    text,
    heading: hs ? hex(hs.color) : null,
    primary: btnBgs[0] ?? linkColors[0],
    accent: btnBgs[1] ?? linkColors[1],
    dark: darks[0],
    surface: lights[0],
    headingFont: family(h),
    bodyFont: family(paras[0] ?? document.body),
    headingWeight: hs ? parseInt(hs.fontWeight, 10) || 700 : 700,
    upper: hs?.textTransform === "uppercase",
    imageRadius: imgRadius,
    buttonRadius: btnRadius,
    title: document.title,
  };
}

/** Same-origin page links, for matching our page slugs to the source site's pages. */
function findLinks() {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))
    .map((a) => ({ href: a.href.split("#")[0]!, text: (a.textContent ?? "").trim().toLowerCase().slice(0, 60) }))
    .filter((l) => l.href.startsWith(location.origin) && !/\.(pdf|jpe?g|png|zip)$/i.test(l.href));
}

function matchPage(slug: string, label: string, links: { href: string; text: string }[], home: string): string | undefined {
  const words = [...(SYNONYMS[slug] ?? []), slug, ...label.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3)];
  let best: { href: string; score: number } | undefined;
  for (const l of links) {
    if (l.href.replace(/\/$/, "") === home.replace(/\/$/, "")) continue;
    const path = new URL(l.href).pathname.toLowerCase();
    let score = 0;
    words.forEach((w, i) => {
      const weight = i < (SYNONYMS[slug]?.length ?? 0) ? 3 - Math.min(2, i) : 1;
      if (path.includes(w)) score += weight * 2;
      if (l.text.includes(w.replace(/-/g, " "))) score += weight;
    });
    // Prefer shallow pages (section landing pages over posts).
    score -= path.split("/").filter(Boolean).length * 0.5;
    // …and listing pages over single items ("causes" over "causes-details").
    if (/detail|single|-post\b|\/\d{4}\//.test(path)) score -= 4;
    if (score > 0 && (!best || score > best.score)) best = { href: l.href, score };
  }
  return best?.href;
}

export async function captureSite(url: string, pages: { slug: string; title: string }[]): Promise<CaptureResult> {
  const start = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 0.5, userAgent: "Mozilla/5.0 (Macintosh) ACFBuilder-Clone/1.0" });
    // tsx/esbuild wraps named functions with __name(); functions passed to page.evaluate need it too.
    await ctx.addInitScript({ content: "window.__name = (f) => f;" });
    const page = await ctx.newPage();
    await page.goto(start, { waitUntil: "load", timeout: 45_000 });
    await page.waitForTimeout(1500);
    await prepare(page);
    const home = page.url();
    const style = await page.evaluate(findStyle);
    const links = await page.evaluate(findLinks);

    const refPages: SiteReference["pages"] = [];
    const photos: CapturedPhoto[] = [];
    const pads: number[] = [];
    for (const p of pages.slice(0, 8)) {
      const target = p.slug === "home" ? home : matchPage(p.slug, p.title, links, home);
      if (!target) continue;
      try {
        if (page.url() !== target) {
          await page.goto(target, { waitUntil: "load", timeout: 45_000 });
          await page.waitForTimeout(1000);
          await prepare(page);
        }
        const blocks = await page.evaluate(findBlocks, MAX_BLOCKS);
        const out: SiteReference["pages"][number]["blocks"] = [];
        for (const b of blocks) {
          const png = await page.screenshot({ fullPage: true, clip: { x: 0, y: b.top, width: VIEW.width, height: Math.min(b.height, 1700) } });
          out.push({ index: b.index, png: new Uint8Array(png), outline: b.outline, bg: b.bg, height: Math.round(b.height) });
          if (b.pad) pads.push(b.pad);
          for (const ph of b.photos) if (photos.length < MAX_PHOTOS && !photos.some((x) => x.url === ph.url)) photos.push({ pageSlug: p.slug, block: b.index, ...ph });
        }
        if (out.length) refPages.push({ slug: p.slug, url: target, title: (await page.title()).slice(0, 120), blocks: out });
      } catch {
        // A page that fails to load is designed normally.
      }
    }
    pads.sort((a, b) => a - b);
    return {
      reference: {
        url: home,
        colors: { background: style.background, text: style.text, heading: style.heading ?? undefined, primary: style.primary, accent: style.accent, dark: style.dark, surface: style.surface },
        fonts: { heading: style.headingFont, body: style.bodyFont },
        headingWeight: style.headingWeight,
        upper: style.upper,
        imageRadius: style.imageRadius,
        buttonRadius: style.buttonRadius,
        sectionPad: pads.length ? pads[Math.floor(pads.length / 2)]! : 80,
        pages: refPages,
      },
      photos,
    };
  } finally {
    await browser.close();
  }
}

/** Downloads the source site's photos into project assets; returns them as design-input photos. */
export async function importPhotos(project: { id: string; organizationId: string }, photos: CapturedPhoto[]): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const ph of photos) {
    try {
      const res = await fetch(ph.url, { signal: AbortSignal.timeout(20_000) });
      const mime = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
      if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength < 15_000 || bytes.byteLength > 10_000_000) continue;
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const storageKey = `org/${project.organizationId}/projects/${project.id}/clone/${randomUUID()}.${ext}`;
      await putObject(storageKey, bytes, mime);
      const name = (ph.alt || `${ph.pageSlug} photo ${ph.block + 1}`).slice(0, 80);
      const [a] = await db
        .insert(assets)
        .values({
          organizationId: project.organizationId,
          projectId: project.id,
          kind: "upload",
          tag: "other",
          fileName: `${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 50) || "photo"}.${ext}`,
          storageKey,
          mime,
          bytes: bytes.byteLength,
          sourceMeta: { clonedFrom: ph.url, page: ph.pageSlug, block: ph.block },
        })
        .returning();
      out.push({ assetId: a!.id, tag: "other", name: `current site, /${ph.pageSlug} block ${ph.block + 1}: ${name}` } as Photo);
    } catch {
      // skip photos that can't be fetched
    }
  }
  return out;
}
