/**
 * Design Engine v2 (docs/08 §4, §9): Gemini designs the layouts.
 *
 *  1. Deal a direction (code)                     → direction.ts
 *  2. Concepts: 3 art-direction ideas with probabilities; keep the least typical (verbalized sampling)
 *  3. Art direction + tokens within the dealt cards
 *  4. Page plan: sections per page with role, surface, composition brief, content
 *  5. Each composed section: nodes, conditioned on retrieved exemplars (parallel, retry once)
 *  Every step has a non-AI fallback (CLAUDE.md): starter tokens / starter library sections.
 */
import { z } from "zod";
import {
  BACKGROUNDS,
  FONT_META,
  SECTION_ROLES,
  SECTION_VARIANTS,
  validateSpec,
  type ComposedFields,
  type ComposedNode,
  type DesignSpec,
  type Direction,
  type PageSectionT,
  type SpecIssue,
  type Tokens,
} from "@acfb/design-spec";
import type { DesignInput } from "../input";
import { starterDesign } from "../starter";
import { briefJson, Session, type GenerateResult } from "../gemini";
import { accentFont, describeCards, dealDirection, TYPE_CARDS, type Cards } from "./direction";
import { pickExemplars } from "./exemplars";
import { blueprint, knowledge, knowledgeVersion } from "./knowledge";
import { applyRhythm } from "./rhythm";
import { cloneDirection, nearestBackground, tokensFromReference, type SiteReference } from "./clone";
import type { PromptImage } from "../gemini";
import { contentRequirements, itemsFor, missingItems, packageRows, pageHolds, type Holds } from "./coverage";
import { normalizeComposed } from "./normalize";
import { OUTPUT_FORMAT, parseWire } from "./wire";

type Role = (typeof SECTION_ROLES)[number];
const LIBRARY_KINDS = ["menu_pricing", "faq", "contact"] as const;

export interface V2Options {
  instructions?: string;
  /** The org's recent design directions, newest first (variety across clients). */
  history?: Cards[];
  seed?: number;
  /** Stock photos available (Pexels/Unsplash key configured). */
  stock?: boolean;
  onlyPage?: string;
  base?: DesignSpec;
  /** Clone mode: the client's current website, rebuilt section by section with new copy. */
  reference?: SiteReference;
  /** Progress callback (activity heartbeats / logs). */
  onStep?: (step: string) => void;
}

export interface V2Result extends GenerateResult {
  direction: Direction;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!, i);
      }
    }),
  );
  return out;
}

const isHex = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-fA-F]{6}$/.test(s.trim());

/* ---------- 2. Concepts ---------- */

const ConceptsWire = z.object({
  concepts: z.array(z.object({ name: z.string(), idea: z.string(), probability: z.number() })),
});

/* ---------- 3. Art direction + tokens ---------- */

function artDirectionWire(cards: Cards) {
  const t = TYPE_CARDS[cards.type]!;
  return z.object({
    subject: z.string().describe("What is specific to THIS business that the design draws on (place, founder, craft, era, customers' words)"),
    signature: z.string().describe("The one signature move, and how it repeats with variation"),
    typeRationale: z.string(),
    paletteRationale: z.string(),
    rhythm: z.string().describe("How surfaces, density and alignment alternate down the home page"),
    brokenConvention: z.string().describe("The one industry convention this design breaks, and why"),
    displayFont: z.enum(t.display as [string, ...string[]]),
    bodyFont: z.enum(t.body as [string, ...string[]]),
    displayWeight: z.enum(t.weights as [string, ...string[]]),
    colors: z.object({
      background: z.string(),
      surface: z.string(),
      text: z.string(),
      textMuted: z.string(),
      border: z.string(),
      primary: z.string(),
      primaryContrast: z.string(),
      secondary: z.string(),
      accent: z.string(),
      dark: z.string(),
      onDark: z.string(),
    }),
  });
}

function tokensFrom(cards: Cards, ad: z.infer<ReturnType<typeof artDirectionWire>>, fallback: Tokens, seed: number): Tokens {
  const c = ad.colors as Record<string, string>;
  const f = fallback.colors as Record<string, string>;
  const pick = (k: string) => (isHex(c[k]) ? c[k]!.trim().toLowerCase() : f[k] ?? "#888888");
  const radius: Tokens["radius"] = cards.mask === "sharp" || cards.mask === "cut" ? "none" : cards.mask === "soft" || cards.mask === "pill" ? "lg" : "md";
  const base = ad.displayFont in FONT_META && ad.bodyFont in FONT_META ? { heading: ad.displayFont, body: ad.bodyFont } : fallback.fonts;
  const accent = accentFont(cards.type, base.heading, seed);
  const fonts = accent ? { ...base, accent } : base;
  return {
    colors: {
      primary: pick("primary"),
      primaryContrast: pick("primaryContrast"),
      secondary: pick("secondary"),
      accent: pick("accent"),
      background: pick("background"),
      surface: pick("surface"),
      text: pick("text"),
      textMuted: pick("textMuted"),
      border: pick("border"),
      dark: isHex(c.dark) ? c.dark.trim().toLowerCase() : undefined,
      onDark: isHex(c.onDark) ? c.onDark.trim().toLowerCase() : undefined,
    },
    fonts: fonts as Tokens["fonts"],
    radius,
    spacing: cards.density === "airy" ? "spacious" : cards.density === "compact" ? "compact" : "comfortable",
    // Crisp 4–6px buttons by default (knowledge/15); pill-shaped sites (pill/arch/circle masks) get pill buttons via --btn-radius.
    buttonStyle: "solid",
    imageStyle: "rounded",
    mood: [],
    displayWeight: ad.displayWeight as Tokens["displayWeight"],
    displayCase: TYPE_CARDS[cards.type]?.upper ? "upper" : "none",
    mask: cards.mask,
    motion: cards.motion,
  };
}

/* ---------- 4. Page plan ---------- */

function planWire(slugs: string[]) {
  return z.object({
    headerVariant: z.enum(SECTION_VARIANTS.header),
    footerVariant: z.enum(SECTION_VARIANTS.footer),
    pages: z.array(
      z.object({
        slug: z.enum(slugs as [string, ...string[]]),
        title: z.string(),
        sections: z.array(
          z.object({
            kind: z.enum(["composed", ...LIBRARY_KINDS]),
            role: z.enum(SECTION_ROLES),
            background: z.enum(BACKGROUNDS),
            brief: z.string().describe("Composition brief: construction/recipe, focal element, column split, overlap, motion (≤ 60 words)"),
            content: z.string().describe("Every real fact, list item and piece of copy from the client brief that goes here (≤ 100 words)"),
          }),
        ),
      }),
    ),
  });
}
type PlannedSection = z.infer<ReturnType<typeof planWire>>["pages"][number]["sections"][number];

/* ---------- fallbacks ---------- */

const ROLE_FALLBACK: Record<Role, PageSectionT["type"][]> = {
  hero: ["hero"],
  intro: ["about_split", "features_grid"],
  proof: ["testimonials", "stats", "trust_bar"],
  offer: ["services_list", "features_grid", "menu_pricing"],
  story: ["about_split"],
  people: ["team"],
  gallery: ["gallery"],
  process: ["features_grid"],
  reassurance: ["faq", "features_grid"],
  action: ["cta_banner"],
  contact: ["contact"],
  other: ["features_grid", "cta_banner"],
};

function starterSectionFor(starter: DesignSpec, slug: string, types: PageSectionT["type"][]): PageSectionT | undefined {
  const pages = [starter.pages.find((p) => p.slug === slug), ...starter.pages].filter(Boolean) as DesignSpec["pages"];
  for (const t of types) {
    for (const p of pages) {
      const s = p.sections.find((x) => x.type === t);
      if (s) return s;
    }
  }
  return undefined;
}

/* ---------- clone: plan a page from the current site's blocks ---------- */

const RefPlanWire = z.object({
  title: z.string(),
  sections: z.array(
    z.object({
      block: z.number().describe("Block number from the current site"),
      kind: z.enum(["composed", ...LIBRARY_KINDS]),
      role: z.enum(SECTION_ROLES),
      brief: z.string().describe("The block's layout, precisely: column split, alignment, image placement, number of items, buttons (≤ 60 words)"),
      content: z.string().describe("Which real facts from the client brief go here — new copy on the block's topic (≤ 100 words)"),
    }),
  ),
});

async function planFromReference(
  ai: Session,
  rp: SiteReference["pages"][number],
  input: DesignInput,
  brief: string,
  directionText: string,
  tokens: Tokens,
): Promise<{ page: z.infer<ReturnType<typeof planWire>>["pages"][number]; images: PromptImage[] } | null> {
  const blocks = rp.blocks.slice(0, 10);
  try {
    const r = await ai.object(
      RefPlanWire,
      knowledge("page"),
      {
        text: `We are rebuilding the client's CURRENT website page "${rp.title}" (${rp.url}) as our page /${rp.slug}: same layout, new content.
The attached images are its section blocks, in order (image 1 = block 0, …):
${blocks.map((b, i) => `- Block ${i} (${b.height}px tall, background ${b.bg}): ${b.outline}`).join("\n")}

Design direction:
${directionText}

Required content per page (the client's own lists; never drop items or prices):
${contentRequirements(input, [rp.slug])}

Plan one section per block, in the same order. Skip only blocks that are cookie notices, pop-ups, empty spacers or duplicated navigation.
The first section is role "hero". kind "composed" for almost everything; "contact" for a contact form/map block; "faq" for an FAQ accordion with 3+ real FAQs; "menu_pricing" for a real menu/price list.
Brief: describe the block's layout so a designer can recreate it. Content: the facts from the client brief that this block should present (the old site's words are only a hint of the topic; never reuse them).

Client brief (JSON):
${brief}`,
        images: blocks.map((b) => b.png),
      },
    );
    const sections: PlannedSection[] = [];
    const images: PromptImage[] = [];
    for (const s of r.sections) {
      const b = blocks[s.block];
      if (!b) continue;
      sections.push({ kind: s.kind, role: s.role, background: nearestBackground(b.bg, tokens), brief: s.brief, content: s.content });
      images.push(b.png);
    }
    if (!sections.length) return null;
    if (sections[0]!.role !== "hero") sections[0]!.role = "hero";
    // Page names come from the CC form, never the old site's <title> ("About | Old Name").
    const title = input.pages.find((p) => p.slug === rp.slug)?.title ?? r.title;
    return { page: { slug: rp.slug, title, sections }, images };
  } catch {
    return null;
  }
}

/* ---------- main ---------- */

export async function generateDesignV2(input: DesignInput, opts: V2Options = {}): Promise<V2Result> {
  const ai = new Session();
  const step = opts.onStep ?? (() => {});
  const starter = starterDesign(input);
  const slugs = input.pages.map((p) => p.slug);
  const issues: SpecIssue[] = [];
  const brief = briefJson(input);
  const photoIds = new Set(input.photos.map((p) => p.assetId));
  const reuse = opts.onlyPage && opts.base?.direction ? opts.base : undefined;

  /* 1–3: direction and tokens (or reuse when regenerating one page) */
  let direction: Direction;
  let tokens: Tokens;
  if (reuse?.direction) {
    direction = reuse.direction;
    tokens = reuse.tokens;
  } else if (opts.reference) {
    // Clone: style comes from the current site, not from the deck.
    const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
    tokens = tokensFromReference(opts.reference, starter.tokens);
    const cards = dealDirection({
      industry: `${input.business.industry} ${input.business.industryLabel}`,
      clientPhotos: input.photos.length,
      stock: opts.stock ?? false,
      style: input.brand.style,
      history: [],
      seed,
    });
    cards.mask = tokens.mask ?? cards.mask;
    cards.motion = "calm";
    // The current site's own decoration is in the reference screenshots; don't add a dealt motif on top.
    cards.motif = "none";
    cards.density = tokens.spacing === "spacious" ? "airy" : tokens.spacing === "compact" ? "compact" : "balanced";
    direction = cloneDirection(opts.reference, cards, seed, knowledgeVersion());
    step(`clone: style from ${opts.reference.url} (${tokens.fonts.heading} / ${tokens.fonts.body}, ${tokens.colors.primary})`);
  } else {
    const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
    const cards = dealDirection({
      industry: `${input.business.industry} ${input.business.industryLabel}`,
      clientPhotos: input.photos.length,
      stock: opts.stock ?? false,
      style: input.brand.style,
      history: opts.history ?? [],
      seed,
    });
    step(`direction dealt: ${Object.values(cards).join(" · ")}`);

    let concept = { name: "Direct", idea: "Apply the dealt cards faithfully to the subject." };
    try {
      const c = await ai.object(
        ConceptsWire,
        knowledge("direction"),
        `Dealt design direction (fixed decisions):
${describeCards(cards)}

Client brief (JSON):
${brief}
${opts.instructions ? `\nAdmin instructions: ${opts.instructions}\n` : ""}
Based on the above: propose 3 clearly different art-direction concepts for THIS business within the dealt cards.
Each: a 2–4 word name, the idea in ≤ 40 words (what the signature move is and which real detail of the business it comes from),
and the probability (0–1) that a typical web designer would produce this concept for this brief.`,
      );
      const ok = c.concepts.filter((x) => x.name && x.idea);
      // Verbalized sampling: drop the most typical; take the least typical that is still coherent (p ≥ 0.05).
      const sorted = [...ok].sort((a, b) => a.probability - b.probability);
      concept = sorted.find((x) => x.probability >= 0.05) ?? sorted[0] ?? concept;
      step(`concept: ${concept.name}`);
    } catch (e) {
      issues.push({ level: "warning", path: "direction", message: `Concept step failed; applied the dealt cards directly (${(e as Error).message.slice(0, 100)})` });
    }

    let ad: z.infer<ReturnType<typeof artDirectionWire>> | null = null;
    try {
      ad = await ai.object(
        artDirectionWire(cards),
        knowledge("direction"),
        `Dealt design direction (fixed decisions):
${describeCards(cards)}

Chosen concept: "${concept.name}" — ${concept.idea}

Client brief (JSON):
${brief}
${input.brand.colors.length ? `\nClient brand colours (keep the first as "primary" if it passes contrast; build neutrals around them): ${input.brand.colors.join(", ")}` : ""}
${opts.instructions ? `\nAdmin instructions: ${opts.instructions}` : ""}

Based on the above: write the art direction and the colour roles (6-digit hex) for this site.
Colour roles: background (off-white or deep, never pure #fff/#000), surface (a step from background, same family), text (ink), textMuted (≥4.5:1 on background),
border (hairlines), primary (actions; the brand colour), primaryContrast (text on primary), secondary (soft brand companion, used in image placeholders),
accent (a second accent used rarely), dark (deep brand-tinted anchor surface), onDark (text on dark).
Follow 03-color.md and the palette card. Avoid every colour cliché in the ban list.`,
      );
    } catch (e) {
      issues.push({ level: "warning", path: "direction", message: `Art direction failed; used starter colours (${(e as Error).message.slice(0, 100)})` });
    }
    const t = TYPE_CARDS[cards.type]!;
    tokens = ad
      ? tokensFrom(cards, ad, starter.tokens, seed)
      : { ...starter.tokens, fonts: { heading: t.display[0]!, body: t.body[0]!, accent: accentFont(cards.type, t.display[0]!, seed) } as Tokens["fonts"], mask: cards.mask, motion: cards.motion, displayWeight: t.weights[0] };
    direction = {
      cards,
      concept: concept.name.slice(0, 80),
      subject: (ad?.subject ?? concept.idea).slice(0, 600),
      signature: (ad?.signature ?? concept.idea).slice(0, 300),
      typeRationale: (ad?.typeRationale ?? "").slice(0, 300),
      paletteRationale: (ad?.paletteRationale ?? "").slice(0, 300),
      rhythm: (ad?.rhythm ?? "").slice(0, 400),
      brokenConvention: (ad?.brokenConvention ?? "").slice(0, 300),
      knowledgeVersion: knowledgeVersion(),
      seed,
    };
  }

  const directionText = `Dealt cards:
${describeCards(direction.cards)}
Concept: ${direction.concept}
Subject: ${direction.subject}
Signature move: ${direction.signature}
Type: ${tokens.fonts.heading} (display, weight ${tokens.displayWeight ?? "700"}${tokens.displayCase === "upper" ? ", uppercase" : ""}) + ${tokens.fonts.body} (body). ${direction.typeRationale}
Palette: ${direction.paletteRationale}
Page rhythm: ${direction.rhythm}
Convention broken: ${direction.brokenConvention}`;

  /* 4: page plan */
  const allPlanSlugs = opts.onlyPage ? [opts.onlyPage] : slugs;
  // Clone: pages found on the current site are planned block by block from its screenshots.
  const refImages = new WeakMap<PlannedSection, PromptImage>();
  const refPlanned: z.infer<ReturnType<typeof planWire>>["pages"] = [];
  if (opts.reference) {
    for (const rp of opts.reference.pages.filter((p) => allPlanSlugs.includes(p.slug))) {
      step(`clone: planning /${rp.slug} from ${rp.blocks.length} blocks`);
      const planned = await planFromReference(ai, rp, input, brief, directionText, tokens);
      if (!planned) continue;
      refPlanned.push(planned.page);
      planned.page.sections.forEach((ps, i) => refImages.set(ps, planned.images[i]!));
    }
  }
  const planSlugs = allPlanSlugs.filter((s) => !refPlanned.some((p) => p.slug === s));
  step("planning pages");
  let plan: z.infer<ReturnType<typeof planWire>> | null = null;
  if (planSlugs.length) try {
    plan = await ai.object(
      planWire(planSlugs),
      knowledge("page"),
      `Design direction for this site:
${directionText}

Pages to plan, in order: ${planSlugs.join(", ")} (site pages: ${slugs.join(", ")})

Section kinds:
- "composed": a section you will design freely from layout nodes (use for almost everything).
- "menu_pricing": a structured menu/price list (only when the brief has real menu items or prices).
- "faq": an accordion (only when the brief has 3+ real FAQs).
- "contact": contact details, hours, map and form (contact page; optional on home).
Roles: ${SECTION_ROLES.join(", ")}. Backgrounds: background, surface, primary (accent colour), dark (anchor).

Industry blueprint — what a strong ${input.business.industryLabel} site contains (cover these with the client's real facts; the look comes from the direction):
${blueprint(input.business.industry)}

Required content per page (the client's own lists; never drop items or prices):
${contentRequirements(input, planSlugs)}

Rules: home 7–10 sections, other pages 4–7. The first section of every page is role "hero" (inner pages: a shorter hero).
Depth (14-craft): every fact in the brief is used on some page; list pages show every item with its details; no page is a teaser. Use at least three different constructions per page.
Follow the rhythm rules: neighbours differ in ≥2 of alignment / columns / surface / media; 1–3 dark or primary sections per page; never two identical patterns in a row.
Each brief names a concrete construction (see the node vocabulary patterns), the focal element and the motion; each content note names the real facts used.
House style (15): the home page uses at least two editorial details where the brief has the facts — hero edge bar (facts + main action on the photo's bottom edge, instead of a separate strip), facts row (three real numbers under a hairline), numbered photo captions, cards with a detail line and a price row, or one quote band over a photo. Name the detail in that section's brief. Repeated cards in one grid share the same construction so they line up.
${opts.instructions ? `\nAdmin instructions (follow these): ${opts.instructions}` : ""}

Client brief (JSON):
${brief}

Based on the above, plan the pages.`,
    );
  } catch (e) {
    issues.push({ level: "warning", path: "plan", message: `Page plan failed; used the starter page structure (${(e as Error).message.slice(0, 100)})` });
  }
  if (refPlanned.length) {
    plan = {
      headerVariant: plan?.headerVariant ?? starter.global.header.variant,
      footerVariant: plan?.footerVariant ?? starter.global.footer.variant,
      pages: [...refPlanned, ...(plan?.pages ?? [])],
    } as z.infer<ReturnType<typeof planWire>>;
  }

  const basePages = opts.base?.pages ?? starter.pages;
  const links = slugs.map((s) => (s === "home" ? "/" : `/${s}`));
  const photoList = input.photos.map((p) => `${p.assetId} (${p.tag ?? "other"}: ${p.name})`);
  let seq = 0;

  // Flatten every planned section of every page into one job list (one shared pool of Gemini calls).
  type Job = { slug: string; title: string; i: number; planned: PlannedSection[]; id: string };
  const jobs: Job[] = [];
  const pagePlans = new Map<string, { title: string; planned: PlannedSection[] }>();
  for (const slug of slugs) {
    if (opts.onlyPage && opts.onlyPage !== slug) continue;
    const pp = plan?.pages.find((p) => p.slug === slug);
    if (!pp || pp.sections.length === 0) continue;
    // Structured (library) sections show the same data — at most one of each kind per page.
    const seenKinds = new Set<string>();
    const planned = pp.sections.filter((x) => x.kind === "composed" || (!seenKinds.has(x.kind) && Boolean(seenKinds.add(x.kind)))).slice(0, 10);
    pagePlans.set(slug, { title: pp.title, planned });
    planned.forEach((ps, i) => jobs.push({ slug, title: pp.title, i, planned, id: `sec_${ps.kind === "composed" ? ps.role : ps.kind}_${++seq}` }));
  }
  step(`designing ${jobs.length} sections on ${pagePlans.size} pages`);
  let done = 0;
  const results = await mapLimit(jobs, 6, async (j): Promise<PageSectionT | null> => {
    const ps = j.planned[j.i]!;
    const out = await (async (): Promise<PageSectionT | null> => {
      if (ps.kind !== "composed") {
        const s = starterSectionFor(starter, j.slug, [ps.kind]);
        return s ? ({ ...s, id: j.id, background: ps.background, variant: SECTION_VARIANTS[ps.kind][0] } as PageSectionT) : null;
      }
      const fields = await designSection(ai, {
        directionText,
        tokens,
        page: { slug: j.slug, title: j.title, index: j.i, total: j.planned.length },
        neighbours: { prev: j.planned[j.i - 1], next: j.planned[j.i + 1] },
        section: ps,
        brief,
        photos: photoList,
        photoIds,
        links,
        primaryAction: starter.global.header.fields.cta ?? { label: "Get in touch", url: "/contact" },
        instructions: opts.instructions,
        cards: direction.cards,
        issues,
        reference: refImages.get(ps),
      });
      if (fields) return { id: j.id, type: "composed", variant: "custom", background: ps.background, fields } as PageSectionT;
      const fb = starterSectionFor(starter, j.slug, ROLE_FALLBACK[ps.role]);
      issues.push({ level: "warning", path: `pages.${j.slug}.${j.id}`, message: `Designed ${ps.role} section failed twice; used a library section instead` });
      return fb ? ({ ...fb, id: j.id, background: ps.background } as PageSectionT) : null;
    })();
    step(`section ${++done}/${jobs.length} (${j.slug} · ${ps.role})`);
    return out;
  });

  const pages: DesignSpec["pages"] = [];
  for (const slug of slugs) {
    const keep = opts.onlyPage && opts.onlyPage !== slug ? basePages.find((p) => p.slug === slug) : undefined;
    if (keep) {
      pages.push(keep);
      continue;
    }
    const starterPage = starter.pages.find((p) => p.slug === slug)!;
    const pp = pagePlans.get(slug);
    if (!pp) {
      pages.push(starterPage);
      continue;
    }
    const sections = jobs.map((j, k) => (j.slug === slug ? results[k] : null)).filter((s): s is PageSectionT => Boolean(s));
    pages.push({ slug, title: (pp.title || starterPage.title).slice(0, 40), seo: starterPage.seo, sections });
  }

  // Coverage: a list page (Treatments, Team, Menu…) must show the client's whole list. If the model
  // left items out, add the structured list from the starter design (non-AI fallback).
  const REPAIR: Record<Holds, PageSectionT["type"][]> = { services: ["services_list"], team: ["team"], menu: ["menu_pricing"], packages: ["services_list"], areas: [] };
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]!;
    const h = pageHolds(p.slug);
    if (!h || !pagePlans.has(p.slug)) continue;
    const items = itemsFor(input, h);
    const miss = items.length ? missingItems(p, items) : [];
    if (!miss.length) continue;
    const found = starterSectionFor(starter, p.slug, REPAIR[h]);
    // Packages reuse the price-list section with the client's packages as rows.
    const add =
      found && h === "packages"
        ? ({ ...found, variant: "list-with-price", fields: { ...(found.fields as object), title: "Packages", intro: undefined, items: packageRows(input) } } as PageSectionT)
        : found;
    if (add) {
      const sections = [...p.sections];
      sections.splice(Math.min(1, sections.length), 0, { ...add, id: `sec_${add.type}_cov_${i}` } as PageSectionT);
      pages[i] = { ...p, sections };
    }
    issues.push({
      level: "warning",
      path: `pages.${p.slug}`,
      message: `${miss.length} of ${items.length} ${h} were missing on /${p.slug} (${miss.slice(0, 4).map((m) => m.name).join(", ")})${add ? "; added the full list" : ""}`,
    });
    step(`coverage: ${miss.length} ${h} missing on /${p.slug}${add ? " → added the full list" : ""}`);
  }

  // Every page needs exactly one <h1>: only a hero renders it (classic hero, or a composed hero with a
  // heading). If the planned hero failed or was never planned (QA: /contact had 0 <h1>), put the
  // starter page's hero first (non-AI fallback).
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]!;
    if (!p.sections.length) continue;
    const hasHero = p.sections.some(
      (s) => s.type === "hero" || (s.type === "composed" && s.fields.role === "hero" && s.fields.nodes.some((n) => n.type === "heading")),
    );
    if (hasHero) continue;
    const hero = starterSectionFor(starter, p.slug, ["hero"]);
    if (!hero) continue;
    pages[i] = { ...p, sections: [{ ...hero, id: `sec_hero_fix_${i}` } as PageSectionT, ...p.sections] };
    issues.push({ level: "warning", path: `pages.${p.slug}`, message: "Page had no hero (no <h1>); added the starter hero" });
    step(`h1: /${p.slug} had no hero → starter hero added`);
  }

  for (const slug of tidyAccents(pages)) step(`accents: repeats / extras made plain on /${slug}`);

  // Craft guardrails: one xl band per page, the signature mask on ≤ 2 images per page.
  for (let i = 0; i < pages.length && !opts.reference; i++) {
    const r = applyRhythm(pages[i]!);
    if (r.padFixed || r.masksFixed) step(`rhythm /${pages[i]!.slug}: ${r.padFixed} xl → lg, ${r.masksFixed} images → soft`);
  }

  const candidate: DesignSpec = {
    ...starter,
    specVersion: "2.0",
    direction,
    tokens,
    global: {
      header: { ...starter.global.header, variant: plan?.headerVariant ?? starter.global.header.variant },
      footer: { ...starter.global.footer, variant: plan?.footerVariant ?? starter.global.footer.variant, background: "dark" },
    },
    pages: pages.map((p) => (p.sections.length ? p : starter.pages.find((x) => x.slug === p.slug)!)),
  };
  // Section ids must be unique across the site; one clash would otherwise throw away the whole design.
  // (Copies, so the starter design used as the fallback below is left untouched.)
  const seen = new Set<string>();
  candidate.pages = candidate.pages.map((p) => ({
    ...p,
    sections: p.sections.map((s) => {
      let id = s.id;
      for (let n = 2; seen.has(id); n++) id = `${s.id.slice(0, 34)}_d${n}`;
      seen.add(id);
      return id === s.id ? s : ({ ...s, id } as PageSectionT);
    }),
  }));
  const res = validateSpec(JSON.parse(JSON.stringify(candidate)));
  if (!res.ok || !res.spec) {
    const safe = validateSpec({ ...starter, tokens });
    return {
      spec: (safe.spec ?? starter) as DesignSpec,
      issues: [...issues, ...res.issues, { level: "warning", path: "", message: "Designed layout had structural errors; used the starter layout with the new direction's colours" }],
      usage: ai.usage,
      direction,
    };
  }
  return { spec: res.spec, issues: [...issues, ...res.issues], usage: ai.usage, direction };
}

/**
 * Two-tone accents must not repeat across the site ("*Time to rest.*" on three headings reads lazy):
 * keep the first, drop the repeated *phrase* from later headings (only when words remain); and at
 * most 4 per page (Stillwater home had 7) — later ones become plain. Edits `pages` in place;
 * returns the slugs it changed.
 */
export function tidyAccents(pages: DesignSpec["pages"]): string[] {
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const used = new Set<string>();
  const touched: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]!;
    let changed = false;
    let accents = 0;
    const sections = p.sections.map((s) => {
      if (s.type !== "composed") return s;
      const nodes = s.fields.nodes.map((n) => {
        if (n.type !== "heading" || !n.text?.includes("*")) return n;
        let text = n.text;
        for (const m of n.text.matchAll(/\*([^*]+)\*/g)) {
          const k = norm(m[1]!);
          if (!used.has(k)) {
            used.add(k);
            continue;
          }
          const rest = text.replace(m[0], "").replace(/\s{2,}/g, " ").trim();
          if (rest.replace(/[^a-z0-9]/gi, "").length >= 3) text = rest;
        }
        if (text.includes("*") && ++accents > 4) text = text.replace(/\*([^*]+)\*/g, "$1");
        if (text === n.text) return n;
        changed = true;
        return { ...n, text };
      });
      return { ...s, fields: { ...s.fields, nodes } } as PageSectionT;
    });
    if (changed) {
      pages[i] = { ...p, sections };
      touched.push(p.slug);
    }
  }
  return touched;
}

/* ---------- 5. One composed section ---------- */

/**
 * Soft house-style checks (one retry, result kept either way).
 * Card grids whose cards are built differently (one with a photo background, one with an image,
 * one with an icon, one dark…) read as messy (Harbor & Pine practice areas). Returns problems for
 * a grid of 3+ cards with more than two constructions or more than two surfaces.
 */
function softProblems(f: ComposedFields): string[] {
  const kids = new Map<string, ComposedNode[]>();
  for (const n of f.nodes) if (n.parent) (kids.get(n.parent) ?? kids.set(n.parent, []).get(n.parent)!).push(n);
  const below = (id: string): ComposedNode[] => (kids.get(id) ?? []).flatMap((c) => [c, ...below(c.id)]);
  const out: string[] = [];
  for (const g of f.nodes) {
    if (g.type !== "grid") continue;
    const cards = (kids.get(g.id) ?? []).filter((c) => c.type === "stack" || c.type === "layer" || c.type === "row");
    if (cards.length < 3) continue;
    const sig = (c: ComposedNode) => [...new Set(below(c.id).map((n) => (n.type === "image" && n.place ? "bg-image" : n.type)))].sort().join(",");
    const shapes = new Set(cards.map(sig));
    const surfaces = new Set(cards.map((c) => c.surface ?? "none"));
    if (shapes.size > 2 || surfaces.size > 2)
      out.push(
        `Grid ${g.id}: its ${cards.length} cards are built ${shapes.size} different ways on ${surfaces.size} surfaces. Repeated cards share ONE construction (same child types in the same order, same surface); at most the first card may be a featured variant.`,
      );
  }
  // Display headlines over ~10 words run to 6–8 lines at hero size (Harbor & Pine v3 hero).
  for (const n of f.nodes) {
    if (n.type !== "heading" || !n.text) continue;
    const big = n.size === "display-xl" || n.size === "display" || (!n.size && f.role === "hero");
    const words = n.text.replace(/\*/g, "").trim().split(/\s+/).length;
    if (big && words > 10) out.push(`Heading ${n.id} has ${words} words at display size — keep display headlines to 4–9 words (accent phrase included); move the rest to the lead text.`);
  }
  return out;
}

interface SectionJob {
  directionText: string;
  tokens: Tokens;
  page: { slug: string; title: string; index: number; total: number };
  neighbours: { prev?: PlannedSection; next?: PlannedSection };
  section: PlannedSection;
  brief: string;
  photos: string[];
  photoIds: Set<string>;
  links: string[];
  /** The site's main button (from the client's main goal) — the header uses the same one. */
  primaryAction: { label: string; url: string };
  instructions?: string;
  cards: Cards;
  issues: SpecIssue[];
  /** Clone mode: screenshot of the matching block on the client's current website. */
  reference?: PromptImage;
}

export async function designSection(ai: Session, job: SectionJob, fix?: { previous: unknown; problems: string[] }): Promise<ComposedFields | null> {
  const ps = job.section;
  const hints = ["clean", ps.role, job.cards.hero, job.cards.layout, job.cards.motif, job.cards.mask, ...ps.brief.toLowerCase().split(/[^a-z-]+/)];
  const ex = job.reference ? [] : pickExemplars(ps.role, hints, 3);
  const exText = ex
    .map((e) => `### Reference: ${e.key} (section background: ${e.background})\n${e.note}\n${JSON.stringify(e.section)}`)
    .join("\n\n");
  const nb = (label: string, s?: PlannedSection) => (s ? `${label}: ${s.role} on ${s.background} — ${s.brief}` : `${label}: (none — page ${label === "Previous" ? "start" : "end"})`);

  const prompt = `## Design direction (fixed)
${job.directionText}

## Page "${job.page.title}" (/${job.page.slug === "home" ? "" : job.page.slug}) — section ${job.page.index + 1} of ${job.page.total}
${nb("Previous", job.neighbours.prev)}
${nb("Next", job.neighbours.next)}

## This section
Role: ${ps.role}
Section background: ${ps.background} (text colours switch automatically)
Composition brief: ${ps.brief}
Content to use: ${ps.content}

${
    job.reference
      ? `## Reference layout — this section on the client's CURRENT website (attached image)
Recreate its structure closely with the node vocabulary: the same column split and alignment, where images sit and their proportions,
the number of cards/items, button placement, background treatment and approximate height. Match image corners to the screenshot
(square → radius "none", rounded → "soft"). Write ALL text new from the client facts — never copy the screenshot's wording, names,
prices or claims; the screenshot only tells you the layout and the topic.`
      : `## Reference sections — structure only. Never copy their ‹placeholder› words, and do not reuse their exact layout; adapt to the brief.
${exText}`
  }

## Client facts (the only facts you may use)
${job.brief}
Current year: ${new Date().getFullYear()}. "Years in business" = current year − founding year, exactly; if unsure, write "Since <founding year>" instead.

Client photos you may use as "img" (id): ${job.photos.length ? job.photos.join("; ") : "none — use stock searches (3–6 concrete words)"}
Site links: ${job.links.join(", ")}
Main action (the client's goal — use exactly this for the primary button, never an action the business doesn't offer): "${job.primaryAction.label}" → ${job.primaryAction.url}${job.instructions ? `\nAdmin instructions: ${job.instructions}` : ""}
${fix ? `\n## Your previous attempt had problems — fix them\n${fix.problems.map((p) => `- ${p}`).join("\n")}\nPrevious attempt: ${JSON.stringify(fix.previous).slice(0, 6000)}\n` : ""}
Craft (14-craft): pad "lg" unless this is the page's one breathing moment; radius "mask" only on this page's feature image, other images "soft" or "none"; write full supporting copy (descriptions of 1–3 sentences per item, every fact named in "Content to use").
Based on the above, design this one section as a flat node list (ids n1, n2…, parents before children).
Real copy only: write finished, specific copy in the business's voice; missing facts → [[NEEDS CONTENT: …]].
Every heading says something new about THIS section's topic: don't reuse the tagline, the hero headline or a stock phrase from the facts as a heading or *accent phrase* (other sections use those).`;

  let lastProblems: string[] = [];
  let lastWire: unknown = null;
  // A valid section that only failed the soft card check: used if the retry fails outright.
  let softFallback: { fields: ComposedFields; issues: { message: string }[] } | null = null;
  for (let attempt = 0; attempt < (fix ? 1 : 2); attempt++) {
    try {
      const text = `${attempt === 0 ? prompt : `${prompt}\n\n## Your previous attempt was invalid — fix these problems\n${lastProblems.map((p) => `- ${p}`).join("\n")}`}\n\n${OUTPUT_FORMAT}`;
      const raw = await ai.json(knowledge("section"), job.reference ? { text, images: [job.reference] } : text);
      const wire = parseWire(raw);
      lastWire = wire;
      const r = normalizeComposed(wire, ps.role, job.photoIds);
      if (r.ok && r.fields) {
        // House style: repeated cards share one construction. Ask once for a fix; keep the result either way.
        const soft = attempt === 0 && !fix && !job.reference ? softProblems(r.fields) : [];
        if (soft.length) {
          lastProblems = soft;
          softFallback = { fields: r.fields, issues: r.issues };
          continue;
        }
        for (const i of r.issues) job.issues.push({ level: "warning", path: `pages.${job.page.slug}.${ps.role}`, message: i.message });
        return r.fields;
      }
      lastProblems = r.issues.filter((i) => i.level === "error").map((i) => `${i.node ?? ""} ${i.message}`.trim());
    } catch (e) {
      lastProblems = [(e as Error).message.slice(0, 200)];
    }
  }
  void lastWire;
  if (softFallback) {
    for (const i of softFallback.issues) job.issues.push({ level: "warning", path: `pages.${job.page.slug}.${ps.role}`, message: i.message });
    return softFallback.fields;
  }
  job.issues.push({ level: "warning", path: `pages.${job.page.slug}.${ps.role}`, message: `Section attempts failed: ${lastProblems.join("; ").slice(0, 300)}` });
  return null;
}
