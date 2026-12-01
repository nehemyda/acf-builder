/**
 * Gemini design generation (via Vercel AI SDK v7, direct @ai-sdk/google).
 * All provider calls in the codebase go through this package (CLAUDE.md).
 */
import { createGoogle } from "@ai-sdk/google";
import { generateText, NoObjectGeneratedError, Output, type LanguageModel } from "ai";
import { z } from "zod";
import {
  BACKGROUNDS,
  FONTS,
  PAGE_SECTION_TYPES,
  SECTION_FIELDS,
  SECTION_VARIANTS,
  Tokens,
  validateSpec,
  type DesignSpec,
  type PageSectionT,
  type SectionType,
  type SpecIssue,
} from "@acfb/design-spec";
import type { DesignInput } from "./input";
import { starterDesign } from "./starter";
import { imageLegend, sectionImageSet, type NoteImage } from "./engine/images";
import { reviseComposed } from "./engine/revise";

export interface AiUsageTotals {
  provider: "google";
  model: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
  durationMs: number;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.AI_MODEL_DESIGN);
}

/** A screenshot (PNG bytes) or any image with its type (e.g. a client's attached JPEG). */
export type PromptImage = Uint8Array | { data: Uint8Array; mediaType: string };
const imagePart = (img: PromptImage) =>
  img instanceof Uint8Array ? { type: "file" as const, data: img, mediaType: "image/png" } : { type: "file" as const, data: img.data, mediaType: img.mediaType };

export class Session {
  readonly usage: AiUsageTotals;
  private model: LanguageModel;
  private started = Date.now();
  private thinking: "low" | "medium" | "high" | undefined;
  /**
   * fast = AI_MODEL_FAST (Flash) for quick checks and small fixes; default = AI_MODEL_DESIGN (Pro).
   * thinking = how much the model reasons before answering (billed as output tokens). "low" for
   * scoring and judging; unset = the model's default (designing).
   */
  constructor(opts: { fast?: boolean; thinking?: "low" | "medium" | "high" } = {}) {
    this.thinking = opts.thinking;
    const apiKey = process.env.GEMINI_API_KEY;
    const modelId = (opts.fast && process.env.AI_MODEL_FAST) || process.env.AI_MODEL_DESIGN;
    if (!apiKey || !modelId) throw new Error("Gemini is not configured (GEMINI_API_KEY / AI_MODEL_DESIGN in .env)");
    this.model = createGoogle({ apiKey })(modelId);
    this.usage = { provider: "google", model: modelId, inputTokens: 0, outputTokens: 0, calls: 0, durationMs: 0 };
  }
  async object<T>(schema: z.ZodType<T>, system: string, prompt: string | { text: string; images: PromptImage[] }): Promise<T> {
    const content =
      typeof prompt === "string"
        ? prompt
        : [{ type: "text" as const, text: prompt.text }, ...prompt.images.map(imagePart)];
    this.usage.calls++;
    try {
      const res = await generateText({
        model: this.model,
        system,
        messages: [{ role: "user", content }],
        output: Output.object({ schema }),
        maxRetries: 2,
        ...(this.thinking ? { providerOptions: { google: { thinkingConfig: { thinkingLevel: this.thinking } } } } : {}),
      });
      this.track(res.usage);
      return res.output as T;
    } catch (e) {
      // Gemini doesn't strictly enforce every limit (e.g. max length). Repair what we can.
      if (!NoObjectGeneratedError.isInstance(e) || !e.text) throw e;
      this.track(e.usage);
      let raw: unknown;
      try {
        raw = JSON.parse(e.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      } catch {
        throw new Error("AI returned text that is not JSON");
      }
      const fixed = repairToSchema(schema, raw);
      if (fixed.success) return fixed.data;
      throw new Error(`AI output did not match the schema: ${fixed.issues.slice(0, 5).join("; ")}`);
    }
  }
  /**
   * Free-form JSON (no schema-constrained decoding). For big node lists: constrained
   * decoding with many optional enum fields made Gemini fill fields at random
   * (e.g. hide:"desktop" everywhere) and drop content. Validate the result yourself.
   */
  async json(system: string, prompt: string | { text: string; images: PromptImage[] }): Promise<unknown> {
    const content =
      typeof prompt === "string"
        ? prompt
        : [{ type: "text" as const, text: prompt.text }, ...prompt.images.map(imagePart)];
    this.usage.calls++;
    const res = await generateText({
      model: this.model,
      system,
      messages: [{ role: "user", content }],
      maxRetries: 2,
      providerOptions: { google: { responseMimeType: "application/json", ...(this.thinking ? { thinkingConfig: { thinkingLevel: this.thinking } } : {}) } },
    });
    this.track(res.usage);
    const text = res.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    try {
      return JSON.parse(text);
    } catch {
      const a = text.indexOf("{");
      const b = text.lastIndexOf("}");
      if (a >= 0 && b > a) return JSON.parse(text.slice(a, b + 1));
      throw new Error("AI returned text that is not JSON");
    }
  }
  private track(u: { inputTokens?: number; outputTokens?: number } | undefined) {
    this.usage.inputTokens += u?.inputTokens ?? 0;
    this.usage.outputTokens += u?.outputTokens ?? 0;
    this.usage.durationMs = Date.now() - this.started;
  }
}

/**
 * Fixes common model mistakes against a Zod schema, then re-validates:
 * overlong strings are trimmed, overlong arrays cut, unknown enum values
 * replaced with the first allowed value. Up to 5 passes.
 */
export function repairToSchema<T>(schema: z.ZodType<T>, value: unknown): { success: true; data: T } | { success: false; issues: string[] } {
  let v: unknown = value;
  for (let pass = 0; pass < 5; pass++) {
    const r = schema.safeParse(v);
    if (r.success) return { success: true, data: r.data };
    let changed = false;
    for (const issue of r.error.issues) {
      const path = issue.path as (string | number)[];
      const parentPath = path.slice(0, -1);
      const key = path[path.length - 1];
      const parent = parentPath.reduce<unknown>((o, k) => (o as Record<string | number, unknown> | undefined)?.[k], v) as Record<string | number, unknown> | undefined;
      const target = key === undefined ? v : parent?.[key];
      const i = issue as { code: string; origin?: string; maximum?: number | bigint; values?: unknown[] };
      if (i.code === "too_big" && typeof target === "string" && typeof i.maximum === "number" && parent && key !== undefined) {
        parent[key] = target.slice(0, Math.max(0, i.maximum - 1)).trimEnd() + "…";
        changed = true;
      } else if (i.code === "too_big" && Array.isArray(target) && typeof i.maximum === "number") {
        target.length = i.maximum;
        changed = true;
      } else if (i.code === "invalid_value" && Array.isArray(i.values) && i.values.length && parent && key !== undefined) {
        parent[key] = i.values[0];
        changed = true;
      } else if (i.code === "too_big" && typeof target === "number" && typeof i.maximum === "number" && parent && key !== undefined) {
        parent[key] = i.maximum;
        changed = true;
      }
    }
    if (!changed) return { success: false, issues: r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`) };
  }
  const last = schema.safeParse(v);
  return last.success ? { success: true, data: last.data } : { success: false, issues: last.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`) };
}

export const SYSTEM = `You are a senior web designer and conversion copywriter building small-business websites.
You design ONLY with a fixed section library and return strict JSON.

Hard rules:
- Never invent facts: prices, credentials, awards, years, statistics, reviews, staff names, insurance names.
  Use the client's content. If a needed fact is missing, write "[[NEEDS CONTENT: what is needed]]".
- Testimonials must be real (from the brief) — otherwise use a single "[[NEEDS CONTENT: a real client review]]" item.
- Fields listed in "aiWrite" are ones the client asked you to write: write them well, in plain friendly language.
- Respect every max length. Short, scannable copy. No lorem ipsum, no emojis.
- Links: use "/" for home, "/<page-slug>" for site pages, or the client's real URLs (tel:, mailto:, https://).
- Images: use {"assetId": "..."} with an id from the client's photos when one fits (match the tag), otherwise
  {"query": "<stock photo search, 3-6 words>"}; always include a short "alt".
- Use a variety of section types and alternate backgrounds so the page has rhythm; never two identical types in a row.`;

/* ---------- Stage 1: plan ---------- */

function planSchema(pageSlugs: string[]) {
  const SectionPlan = z.object({
    type: z.enum(PAGE_SECTION_TYPES as [string, ...string[]]),
    variant: z.string(),
    background: z.enum(BACKGROUNDS),
    purpose: z.string().max(120),
  });
  return z.object({
    tokens: Tokens,
    headerVariant: z.enum(SECTION_VARIANTS.header),
    footerVariant: z.enum(SECTION_VARIANTS.footer),
    pages: z.array(
      z.object({
        slug: z.enum(pageSlugs as [string, ...string[]]),
        title: z.string().max(40),
        sections: z.array(SectionPlan).min(2).max(9),
      }),
    ),
  });
}

function libraryText() {
  return PAGE_SECTION_TYPES.map((t) => `- ${t}: variants ${SECTION_VARIANTS[t].join(", ")}`).join("\n");
}

/* ---------- Stage 2: content per page ---------- */

function pageContentSchema(sections: { id: string; type: SectionType }[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const s of sections) shape[s.id] = SECTION_FIELDS[s.type];
  return z.object(shape);
}

export function briefJson(input: DesignInput) {
  return JSON.stringify(
    {
      ...input,
      photos: input.photos.map((p) => ({ assetId: p.assetId, tag: p.tag ?? "other", name: p.name })),
    },
    null,
    1,
  );
}

export interface GenerateResult {
  spec: DesignSpec;
  issues: SpecIssue[];
  usage: AiUsageTotals;
}

export async function generateDesignWithAI(input: DesignInput, opts: { instructions?: string; onlyPage?: string; base?: DesignSpec } = {}): Promise<GenerateResult> {
  const ai = new Session();
  const starter = starterDesign(input);
  const slugs = input.pages.map((p) => p.slug);
  const fallbackIssues: SpecIssue[] = [];

  const plan = await ai.object(
    planSchema(slugs),
    SYSTEM,
    `Plan a website for this business.

Section library (page sections; header and footer are global):
${libraryText()}

Industry starting point (you may improve it):
${JSON.stringify(starter.pages.map((p) => ({ slug: p.slug, sections: p.sections.map((s) => `${s.type}/${s.variant}/${s.background}`) })))}
Starting tokens: ${JSON.stringify(starter.tokens)}

Token rules: use the client's brand colors when given (primary = their main color). Colors are 6-digit hex.
text/textMuted must be readable on background and surface. Pick fonts that match the style keywords.
Plan every page in this order: ${slugs.join(", ")}. Home: 5-8 sections. Other pages: 2-5 sections.
${opts.instructions ? `\nAdmin instructions (follow these): ${opts.instructions}` : ""}

Client brief (JSON):
${briefJson(input)}`,
  );

  const basePages = opts.base?.pages ?? starter.pages;
  let seq = 0;
  const pages: DesignSpec["pages"] = [];

  for (const slug of slugs) {
    const keep = opts.onlyPage && opts.onlyPage !== slug ? basePages.find((p) => p.slug === slug) : undefined;
    if (keep) {
      pages.push(keep);
      continue;
    }
    const pp = plan.pages.find((p) => p.slug === slug);
    const starterPage = starter.pages.find((p) => p.slug === slug)!;
    const planned = (pp?.sections ?? starterPage.sections.map((s) => ({ type: s.type, variant: s.variant, background: s.background, purpose: "" }))).map((s) => {
      const type = s.type as Exclude<SectionType, "header" | "footer">;
      const variants = SECTION_VARIANTS[type] as readonly string[];
      return { id: `sec_${type}_${++seq}`, type, variant: variants.includes(s.variant) ? s.variant : variants[0]!, background: s.background, purpose: s.purpose };
    });

    const draft = Object.fromEntries(
      planned.map((s) => [s.id, starterPage.sections.find((x) => x.type === s.type)?.fields ?? null]),
    );
    const title = pp?.title ?? starterPage.title;

    let content: Record<string, unknown> = {};
    try {
      content = await ai.object(
        pageContentSchema(planned),
        SYSTEM,
        `Write the content for the "${title}" page (slug "${slug}") of ${input.business.name}.
Sections in order (id → type/variant, purpose):
${planned.map((s) => `- ${s.id} → ${s.type}/${s.variant}: ${s.purpose}`).join("\n")}

Draft content from the client's form (improve wording, keep every real fact, fill aiWrite fields; null = no draft):
${JSON.stringify(draft, null, 1)}

Site pages for links: ${slugs.map((s) => (s === "home" ? "/" : `/${s}`)).join(", ")}
${opts.instructions ? `\nAdmin instructions: ${opts.instructions}` : ""}

Client brief (JSON):
${briefJson(input)}`,
      );
    } catch (e) {
      fallbackIssues.push({ level: "warning", path: `pages.${slug}`, message: `AI content failed for this page; used starter content (${(e as Error).message.slice(0, 120)})` });
    }

    const sections: PageSectionT[] = planned.map((s) => {
      const fields = content[s.id];
      const ok = fields && SECTION_FIELDS[s.type].safeParse(fields).success;
      if (ok) return { id: s.id, type: s.type, variant: s.variant, background: s.background, fields } as PageSectionT;
      const fb = starterPage.sections.find((x) => x.type === s.type);
      if (fb) {
        if (fields) fallbackIssues.push({ level: "warning", path: `pages.${slug}.${s.id}`, message: `AI output for ${s.type} was invalid; used starter content` });
        return { ...fb, id: s.id, variant: s.variant, background: s.background } as PageSectionT;
      }
      return null as unknown as PageSectionT;
    }).filter(Boolean);

    pages.push({
      slug,
      title,
      seo: starterPage.seo,
      sections: sections.length ? sections : starterPage.sections,
    });
  }

  const candidate: DesignSpec = {
    ...starter,
    tokens: opts.onlyPage && opts.base ? opts.base.tokens : plan.tokens,
    global: {
      header: { ...starter.global.header, variant: plan.headerVariant },
      footer: { ...starter.global.footer, variant: plan.footerVariant },
    },
    pages,
  };
  const res = validateSpec(JSON.parse(JSON.stringify(candidate)));
  if (!res.ok || !res.spec) {
    // Structure problem (rare): keep the AI tokens but fall back to starter pages.
    const safe = validateSpec({ ...starter, tokens: plan.tokens });
    return {
      spec: (safe.spec ?? starter) as DesignSpec,
      issues: [...res.issues, { level: "warning", path: "", message: "AI design had structural errors; used starter layout with AI colors" }],
      usage: ai.usage,
    };
  }
  return { spec: res.spec, issues: [...fallbackIssues, ...res.issues], usage: ai.usage };
}

/* ---------- Revisions (client comments / self-review fixes) ---------- */

export interface RevisionNote {
  /** Reviewer comment id: the result reports back on each one (applied or not, and what changed). */
  id?: string;
  pageSlug: string;
  sectionId?: string | null;
  note: string;
  /** Screenshot of the pinned spot and images the reviewer attached ("make it look like this"). */
  images?: NoteImage[];
  /** Images attached to this comment that may be PLACED in the design ("use the attached photo"). */
  attachedPhotos?: { assetId: string; name: string }[];
}

/**
 * Applies notes with one small AI call per affected section (Gemini rejects
 * schemas that cover a whole page). Notes without a section are first routed
 * to the sections they concern. Sections nobody mentioned stay unchanged.
 */
/** Adds the comments' images (if any) to a prompt, with a legend. */
function withImages(text: string, images?: NoteImage[]): string | { text: string; images: PromptImage[] } {
  if (!images?.length) return text;
  return { text: `${text}${imageLegend(images)}`, images };
}

/** What happened to one reviewer comment in an AI revision. */
export interface NoteOutcome {
  done: boolean;
  /** Short sentence for the client: what changed, or why it wasn't changed. */
  change: string;
}

export async function reviseDesignWithAI(
  spec: DesignSpec,
  notes: RevisionNote[],
  input: DesignInput,
  opts: { fast?: boolean } = {},
): Promise<GenerateResult & { summary: string[]; outcomes: Record<string, NoteOutcome> }> {
  // Every note gets an id so the AI can report on it (comments pass their own).
  notes = notes.map((n, i) => ({ ...n, id: n.id ?? `note${i + 1}` }));
  const outcomes: Record<string, NoteOutcome> = {};
  const setOutcome = (id: string | undefined, o: NoteOutcome) => {
    if (id) outcomes[id] = o;
  };
  const ai = new Session({ fast: opts.fast });
  const next: DesignSpec = JSON.parse(JSON.stringify(spec));
  const summary: string[] = [];
  const issues: SpecIssue[] = [];
  const photos = JSON.stringify(input.photos.map((p) => ({ assetId: p.assetId, tag: p.tag })));
  let tokenNotes: string[] = [];
  let tokenNoteIds: string[] = [];

  for (const page of next.pages) {
    const list = notes.filter((n) => n.pageSlug === page.slug);
    if (list.length === 0) continue;
    const ids = new Set(page.sections.map((s) => s.id));
    type Item = { id: string; note: string };
    const perSection = new Map<string, Item[]>();
    const noteImages = new Map<string, { id: string; images?: NoteImage[] }[]>();
    const attachedPhotos = new Map<string, { assetId: string; name: string; noteId: string }[]>();
    const loose: Item[] = [];
    for (const n of list) {
      const item = { id: n.id!, note: n.note };
      if (n.sectionId && ids.has(n.sectionId)) {
        perSection.set(n.sectionId, [...(perSection.get(n.sectionId) ?? []), item]);
        if (n.images?.length) noteImages.set(n.sectionId, [...(noteImages.get(n.sectionId) ?? []), { id: n.id!, images: n.images }]);
        if (n.attachedPhotos?.length) attachedPhotos.set(n.sectionId, [...(attachedPhotos.get(n.sectionId) ?? []), ...n.attachedPhotos.map((a) => ({ ...a, noteId: n.id! }))]);
      } else loose.push(item);
    }

    // Route page-level notes (no pinned section) to sections and/or tokens.
    if (loose.length) {
      const route = await ai.object(
        z.object({ sectionIds: z.array(z.enum([...ids] as [string, ...string[]])).max(6), changesColorsOrFonts: z.boolean() }),
        SYSTEM,
        `Which sections of the "${page.title}" page does this feedback concern? Also say if it asks to change site colors or fonts.
Feedback:\n${loose.map((l) => `- ${l.note}`).join("\n")}
Sections: ${page.sections.map((s) => `${s.id} (${s.type}: ${JSON.stringify(s.fields).slice(0, 120)})`).join("\n")}`,
      );
      for (const id of route.sectionIds) perSection.set(id, [...(perSection.get(id) ?? []), ...loose]);
      if (route.changesColorsOrFonts) {
        tokenNotes = [...tokenNotes, ...loose.map((l) => l.note)];
        tokenNoteIds = [...tokenNoteIds, ...loose.map((l) => l.id)];
      }
      if (!route.sectionIds.length && !route.changesColorsOrFonts) {
        for (const l of loose) setOutcome(l.id, { done: false, change: "Couldn't tell which part of the page this is about — please place the pin on the exact spot." });
      }
    }

    // Sections are independent: revise up to 4 at a time (self-review was the slowest step).
    const jobs = [...perSection];
    const reviseOne = async ([id, items]: [string, Item[]]) => {
      const idx = page.sections.findIndex((s) => s.id === id);
      const s = page.sections[idx]!;
      const sectionNotes = items.map((i) => i.note);
      const noteIds = items.map((i) => i.id);
      /** Records the AI's per-comment report; comments it forgot get the section summary. */
      const report = (applied: { id: string; done: boolean; change: string }[], fallback: string) => {
        for (const it of items) {
          const a = applied.find((x) => x.id === it.id);
          setOutcome(it.id, a ? { done: a.done, change: a.change || fallback } : { done: true, change: fallback });
        }
      };
      const failAll = (why: string) => {
        for (const it of items) setOutcome(it.id, { done: false, change: `Not changed: ${why}` });
      };
      if (s.type === "composed") {
        const r = await reviseComposed(ai, next, s.fields, s.background, sectionNotes, {
          noteIds,
          images: sectionImageSet(noteImages.get(id) ?? []),
          pageTitle: page.title,
          // Images the reviewer attached may be placed too (e.g. "use the attached photo here").
          photos: [
            ...input.photos.map((p) => `${p.assetId} (${p.tag ?? "other"}: ${p.name})`),
            ...(attachedPhotos.get(id) ?? []).map((a) => `${a.assetId} (photo the reviewer attached to comment [${a.noteId}]: ${a.name} — use it when that comment asks for it)`),
          ],
          photoIds: new Set([...input.photos.map((p) => p.assetId), ...(attachedPhotos.get(id) ?? []).map((a) => a.assetId)]),
          links: next.pages.map((p) => (p.slug === "home" ? "/" : `/${p.slug}`)),
        });
        if (r.fields) {
          page.sections[idx] = { ...s, fields: r.fields } as PageSectionT;
          summary.push(`${page.title} › ${s.fields.name}: ${sectionNotes.join("; ").slice(0, 180)}`);
          report(r.applied, `Updated the “${s.fields.name}” section as asked.`);
        } else {
          issues.push({ level: "warning", path: `pages.${page.slug}.${id}`, message: `Could not apply feedback to this section: ${r.problems.join("; ").slice(0, 160)}` });
          failAll("the AI couldn't produce a valid version of this section. The team will look at it.");
        }
        return;
      }
      try {
        const out = await ai.object(
          z.object({
            variant: z.enum(SECTION_VARIANTS[s.type]),
            background: z.enum(BACKGROUNDS),
            fields: SECTION_FIELDS[s.type],
            summary: z.string().max(200),
            applied: z.array(z.object({ id: z.string(), done: z.boolean(), change: z.string() })),
          }),
          SYSTEM,
          withImages(
            `Revise this "${s.type}" section on the "${page.title}" page. Do exactly what the feedback asks; keep everything else the same.
Feedback:\n${items.map((l) => `- [${l.id}] ${l.note}`).join("\n")}
In "applied", report on each feedback id (${noteIds.join(", ")}): done or not, and one short sentence the client will read (what you changed, or why not). "done" is true ONLY if you changed the section for it; ignored, impossible or empty requests are done: false.

Current section: ${JSON.stringify({ variant: s.variant, background: s.background, fields: s.fields })}
Allowed variants: ${SECTION_VARIANTS[s.type].join(", ")}. Client photos you may use: ${photos}${
              attachedPhotos.get(id)?.length
                ? `\nPhotos the reviewer attached (use {"assetId": "<id>"} when their comment asks for it): ${JSON.stringify(attachedPhotos.get(id)!.map((a) => ({ assetId: a.assetId, forComment: a.noteId, name: a.name })))}`
                : ""
            }`,
            sectionImageSet(noteImages.get(id) ?? []),
          ),
        );
        page.sections[idx] = { ...s, variant: out.variant, background: out.background, fields: out.fields } as PageSectionT;
        summary.push(`${page.title} › ${s.type}: ${out.summary}`);
        report(out.applied.map((a) => ({ ...a, change: a.change.slice(0, 240) })), out.summary);
      } catch (e) {
        issues.push({ level: "warning", path: `pages.${page.slug}.${id}`, message: `Could not apply feedback to this section: ${(e as Error).message.slice(0, 160)}` });
        failAll("the AI couldn't produce a valid version of this section. The team will look at it.");
      }
    };
    for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(reviseOne));
  }

  if (tokenNotes.length) {
    try {
      next.tokens = await reviseTokens(ai, next.tokens, tokenNotes);
      summary.push("Site colors / fonts updated");
      for (const id of tokenNoteIds) if (!outcomes[id]?.done) setOutcome(id, { done: true, change: "Updated the site's colours / fonts." });
    } catch (e) {
      for (const id of tokenNoteIds) if (!outcomes[id]) setOutcome(id, { done: false, change: "Not changed: the colours / fonts couldn't be updated. The team will look at it." });
      issues.push({ level: "warning", path: "tokens", message: `Could not update colors/fonts: ${(e as Error).message.slice(0, 160)}` });
    }
  }

  const res = validateSpec(next);
  if (!res.ok || !res.spec) {
    issues.push(...res.issues, { level: "warning", path: "", message: "Revision produced an invalid spec; kept the previous version" });
    // Nothing was kept: every comment stays open.
    const none = Object.fromEntries(notes.map((n) => [n.id!, { done: false, change: "Not changed: the revision couldn't be saved. The team will look at it." }]));
    return { spec, issues, usage: ai.usage, summary, outcomes: none };
  }
  // Notes the AI never reached (e.g. a page that no longer exists) stay open.
  for (const n of notes) if (!outcomes[n.id!]) setOutcome(n.id, { done: false, change: "Not changed: couldn't find this spot in the current design." });
  return { spec: res.spec, issues: [...issues, ...res.issues], usage: ai.usage, summary, outcomes };
}

/**
 * Changes colours/fonts from free-text feedback. Uses a small wire schema (the full Tokens
 * schema with ~50 fonts is too big for Gemini); merged into the current tokens and validated.
 */
export async function reviseTokens(ai: Session, tokens: Tokens, notes: string[]): Promise<Tokens> {
  const TokenWire = z.object({ colors: z.record(z.string(), z.string()), headingFont: z.string(), bodyFont: z.string() });
  const out = await ai.object(
    TokenWire,
    SYSTEM,
    `Update the site design tokens for this feedback. Change only what is asked; return every colour role.
Feedback:\n${notes.map((l) => `- ${l}`).join("\n")}
Current colours: ${JSON.stringify(tokens.colors)}
Current fonts: ${tokens.fonts.heading} / ${tokens.fonts.body}. Allowed fonts: ${FONTS.join(", ")}`,
  );
  const colors = { ...tokens.colors } as Record<string, string | undefined>;
  for (const [k, v] of Object.entries(out.colors)) if (k in colors && k !== "accentOnDark" && /^#[0-9a-fA-F]{6}$/.test(v)) colors[k] = v.toLowerCase();
  const ok = (f: string) => (FONTS as readonly string[]).includes(f);
  return {
    ...tokens,
    colors: colors as Tokens["colors"],
    fonts: { heading: ok(out.headingFont) ? out.headingFont : tokens.fonts.heading, body: ok(out.bodyFont) ? out.bodyFont : tokens.fonts.body } as Tokens["fonts"],
  };
}

/* ---------- Self-review (vision) ---------- */

const ReviewSchema = z.object({
  issues: z
    .array(
      z.object({
        pageSlug: z.string(),
        sectionId: z.string().nullable(),
        severity: z.enum(["high", "medium", "low"]),
        problem: z.string().max(200),
        fix: z.string().max(300),
      }),
    )
    .max(12),
});

/**
 * Looks at rendered screenshots (desktop + mobile per page) and returns fixes.
 * Only high/medium issues are worth a revision pass.
 */
export async function selfReviewWithAI(
  shots: { pageSlug: string; desktop: Uint8Array; mobile: Uint8Array }[],
  spec: DesignSpec,
): Promise<{ notes: RevisionNote[]; all: z.infer<typeof ReviewSchema>["issues"]; usage: AiUsageTotals }> {
  // Flash is much faster at looking at screenshots; the main design stays on Pro.
  const ai = new Session({ fast: true });
  const out = await ai.object(
    ReviewSchema,
    "You are a meticulous web design QA reviewer. You review rendered screenshots of a small-business website.",
    {
      text: `Screenshots follow, in pairs (desktop 1440px, then mobile 375px) for pages: ${shots.map((s) => s.pageSlug).join(", ")}.
Check: text overflow or cut-off, cramped spacing, low contrast, images that don't fit the business, back-to-back sections that look the same,
weak visual hierarchy on mobile, buttons that are hard to see. Ignore "Photo: …" placeholder boxes (stock photos are added later) and "[[NEEDS CONTENT …]]" text.
Section ids by page: ${JSON.stringify(Object.fromEntries(spec.pages.map((p) => [p.slug, p.sections.map((s) => `${s.id}(${s.type})`)])))}
Return at most 12 concrete issues with a fix written as an instruction to a designer.`,
      images: shots.flatMap((s) => [s.desktop, s.mobile]),
    },
  );
  const notes = out.issues
    .filter((i) => i.severity !== "low")
    .map((i) => ({ pageSlug: i.pageSlug, sectionId: i.sectionId, note: `${i.problem} → ${i.fix}` }));
  return { notes, all: out.issues, usage: ai.usage };
}

/** Lists Gemini models available to the key (used to pick AI_MODEL_* at setup). */
export async function listGeminiModels(apiKey: string): Promise<{ name: string; methods: string[] }[]> {
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": apiKey } });
  if (!res.ok) throw new Error(`Model list failed: ${res.status}`);
  const json = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  return (json.models ?? []).map((m) => ({ name: m.name.replace(/^models\//, ""), methods: m.supportedGenerationMethods ?? [] }));
}
