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
  type DesignSpec,
  type Direction,
  type PageSectionT,
  type SpecIssue,
  type Tokens,
} from "@acfb/design-spec";
import type { DesignInput } from "../input";
import { starterDesign } from "../starter";
import { briefJson, Session, type GenerateResult } from "../gemini";
import { describeCards, dealDirection, TYPE_CARDS, type Cards } from "./direction";
import { pickExemplars } from "./exemplars";
import { knowledge, knowledgeVersion } from "./knowledge";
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

function tokensFrom(cards: Cards, ad: z.infer<ReturnType<typeof artDirectionWire>>, fallback: Tokens): Tokens {
  const c = ad.colors as Record<string, string>;
  const f = fallback.colors as Record<string, string>;
  const pick = (k: string) => (isHex(c[k]) ? c[k]!.trim().toLowerCase() : f[k] ?? "#888888");
  const radius: Tokens["radius"] = cards.mask === "sharp" || cards.mask === "cut" ? "none" : cards.mask === "soft" || cards.mask === "pill" ? "lg" : "md";
  const fonts = ad.displayFont in FONT_META && ad.bodyFont in FONT_META ? { heading: ad.displayFont, body: ad.bodyFont } : fallback.fonts;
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
    buttonStyle: cards.mask === "sharp" || cards.mask === "cut" ? "solid" : "pill",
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
            content: z.string().describe("Which real facts and copy from the client brief go here (≤ 60 words)"),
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
      ? tokensFrom(cards, ad, starter.tokens)
      : { ...starter.tokens, fonts: { heading: t.display[0]!, body: t.body[0]! } as Tokens["fonts"], mask: cards.mask, motion: cards.motion, displayWeight: t.weights[0] };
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
  const planSlugs = opts.onlyPage ? [opts.onlyPage] : slugs;
  step("planning pages");
  let plan: z.infer<ReturnType<typeof planWire>> | null = null;
  try {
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

Rules: home 6–9 sections, other pages 3–6. The first section of every page is role "hero" (inner pages: a shorter hero).
Follow the rhythm rules: neighbours differ in ≥2 of alignment / columns / surface / media; 1–3 dark or primary sections per page; never two identical patterns in a row.
Each brief names a concrete construction (see the node vocabulary patterns), the focal element and the motion; each content note names the real facts used.
${opts.instructions ? `\nAdmin instructions (follow these): ${opts.instructions}` : ""}

Client brief (JSON):
${brief}

Based on the above, plan the pages.`,
    );
  } catch (e) {
    issues.push({ level: "warning", path: "plan", message: `Page plan failed; used the starter page structure (${(e as Error).message.slice(0, 100)})` });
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

/* ---------- 5. One composed section ---------- */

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
}

export async function designSection(ai: Session, job: SectionJob, fix?: { previous: unknown; problems: string[] }): Promise<ComposedFields | null> {
  const ps = job.section;
  const hints = [ps.role, job.cards.hero, job.cards.layout, job.cards.motif, job.cards.mask, ...ps.brief.toLowerCase().split(/[^a-z-]+/)];
  const ex = pickExemplars(ps.role, hints, 3);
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

## Reference sections — structure only. Never copy their ‹placeholder› words, and do not reuse their exact layout; adapt to the brief.
${exText}

## Client facts (the only facts you may use)
${job.brief}

Client photos you may use as "img" (id): ${job.photos.length ? job.photos.join("; ") : "none — use stock searches (3–6 concrete words)"}
Site links: ${job.links.join(", ")}
Main action (the client's goal — use exactly this for the primary button, never an action the business doesn't offer): "${job.primaryAction.label}" → ${job.primaryAction.url}${job.instructions ? `\nAdmin instructions: ${job.instructions}` : ""}
${fix ? `\n## Your previous attempt had problems — fix them\n${fix.problems.map((p) => `- ${p}`).join("\n")}\nPrevious attempt: ${JSON.stringify(fix.previous).slice(0, 6000)}\n` : ""}
Based on the above, design this one section as a flat node list (ids n1, n2…, parents before children).
Real copy only: write finished, specific copy in the business's voice; missing facts → [[NEEDS CONTENT: …]].`;

  let lastProblems: string[] = [];
  let lastWire: unknown = null;
  for (let attempt = 0; attempt < (fix ? 1 : 2); attempt++) {
    try {
      const raw = await ai.json(
        knowledge("section"),
        `${attempt === 0 ? prompt : `${prompt}\n\n## Your previous attempt was invalid — fix these problems\n${lastProblems.map((p) => `- ${p}`).join("\n")}`}\n\n${OUTPUT_FORMAT}`,
      );
      const wire = parseWire(raw);
      lastWire = wire;
      const r = normalizeComposed(wire, ps.role, job.photoIds);
      if (r.ok && r.fields) {
        for (const i of r.issues) job.issues.push({ level: "warning", path: `pages.${job.page.slug}.${ps.role}`, message: i.message });
        return r.fields;
      }
      lastProblems = r.issues.filter((i) => i.level === "error").map((i) => `${i.node ?? ""} ${i.message}`.trim());
    } catch (e) {
      lastProblems = [(e as Error).message.slice(0, 200)];
    }
  }
  void lastWire;
  job.issues.push({ level: "warning", path: `pages.${job.page.slug}.${ps.role}`, message: `Section attempts failed: ${lastProblems.join("; ").slice(0, 300)}` });
  return null;
}
