/**
 * Design activities (Phase 2): generate / revise a design version, screenshot it,
 * and let the AI review its own screenshots.
 */
import { deviceNote } from "@acfb/shared";
import { chromium } from "playwright";
import {
  aiConfigured,
  buildDesignInput,
  generateDesignV2,
  generateDesignWithAI,
  type Cards,
  reviseDesignWithAI,
  selfReviewWithAI,
  starterDesign,
  type AiUsageTotals,
} from "@acfb/ai";
import { validateSpec, type DesignSpec } from "@acfb/design-spec";
import { contentChanges, type Answers } from "@acfb/industries";
import { signPreviewToken } from "@acfb/shared/sign";
import {
  and,
  assets,
  db,
  designComments,
  designs,
  desc,
  eq,
  formSubmissions,
  inArray,
  isNull,
  lte,
  max,
  projects,
  writeAudit,
  type AiUsage,
  type DesignIssue,
} from "@acfb/db";
import { designSpeedFor } from "@acfb/db/settings";
import { getObjectBytes, putObject } from "./storage";
import { captureSite, importPhotos } from "./clone/capture";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
export const SCREEN_WIDTHS = [1440, 768, 375] as const;

/** "content": apply edits to the client's content (CC form) to the current design, keeping its look. */
export type DesignMode = "new" | "regenerate" | "revise" | "content";

export interface CreateDesignInput {
  projectId: string;
  mode: DesignMode;
  instructions?: string;
  onlyPage?: string;
  actorId?: string | null;
}

/** clone: built from the client's current website ("Keep my current design") — goes straight to build. */
export type CreateDesignResult = { ok: true; designId: string; usedAi: boolean; clone?: boolean } | { ok: false; error: string; designId?: string };

function toUsage(u: AiUsageTotals, step = "design"): AiUsage {
  return {
    provider: u.provider,
    model: u.model,
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    durationMs: u.durationMs,
    calls: u.calls,
    steps: { [step]: { model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, calls: u.calls, durationMs: u.durationMs } },
  };
}

/** Adds a later step's usage (e.g. the visual review) to a design's recorded usage. */
export function addUsage(base: AiUsage | null | undefined, step: string, ...parts: AiUsageTotals[]): AiUsage {
  const s = parts.reduce(
    (t, u) => ({ model: t.model || u.model, inputTokens: t.inputTokens + u.inputTokens, outputTokens: t.outputTokens + u.outputTokens, calls: t.calls + u.calls, durationMs: Math.max(t.durationMs, u.durationMs) }),
    { model: "", inputTokens: 0, outputTokens: 0, calls: 0, durationMs: 0 },
  );
  const prev = base?.steps?.[step];
  const merged = prev
    ? { model: prev.model, inputTokens: prev.inputTokens + s.inputTokens, outputTokens: prev.outputTokens + s.outputTokens, calls: prev.calls + s.calls, durationMs: prev.durationMs + s.durationMs }
    : s;
  return {
    provider: base?.provider ?? "google",
    model: base?.model ?? s.model,
    inputTokens: (base?.inputTokens ?? 0) + s.inputTokens,
    outputTokens: (base?.outputTokens ?? 0) + s.outputTokens,
    durationMs: (base?.durationMs ?? 0) + s.durationMs,
    calls: (base?.calls ?? 0) + s.calls,
    steps: { ...(base?.steps ?? {}), [step]: merged },
  };
}

export async function createDesignVersion(input: CreateDesignInput): Promise<CreateDesignResult> {
  const project = await db.query.projects.findFirst({ where: eq(projects.id, input.projectId) });
  if (!project) return { ok: false, error: "Project not found" };
  const sub = await db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, project.id), eq(formSubmissions.isDraft, false)),
    orderBy: desc(formSubmissions.version),
  });
  if (!sub) return { ok: false, error: "No submitted CC form" };
  const brief = buildDesignInput(sub.data as Answers);
  const prev = project.currentDesignId ? await db.query.designs.findFirst({ where: eq(designs.id, project.currentDesignId) }) : undefined;

  const [{ v } = { v: 0 }] = await db.select({ v: max(designs.version) }).from(designs).where(eq(designs.projectId, project.id));
  const useAi = aiConfigured();
  const source = input.mode === "revise" || input.mode === "content" ? "ai_revision" : useAi ? "ai_generate" : "starter";
  const [row] = await db
    .insert(designs)
    .values({ projectId: project.id, version: (v ?? 0) + 1, source, parentDesignId: prev?.id ?? null, status: "generating", createdBy: input.actorId ?? null })
    .returning();
  if (!row) return { ok: false, error: "Could not create design row" };

  try {
    let spec: DesignSpec;
    let issues: DesignIssue[] = [];
    let usage: AiUsage | undefined;
    let clone = false;

    if (input.mode === "content") {
      if (!useAi) throw new Error("Applying content changes needs Gemini. Add GEMINI_API_KEY and AI_MODEL_DESIGN to .env.");
      if (!prev?.spec) throw new Error("No current design to update");
      const changes = await contentSinceDesign(project.id, prev.createdAt, sub.data as Answers);
      if (!changes.length) throw new Error("The content hasn't changed since this design was made");
      spec = structuredClone(prev.spec);
      // The site name is plain data: set it directly (and the header's text logo if it showed the old name).
      const nameChange = changes.find((c) => c.fieldId === "business.name");
      if (nameChange && brief.business?.name) {
        const header = spec.global.header as { fields?: Record<string, unknown> };
        if (header.fields && header.fields.logo_text === spec.site.name) header.fields.logo_text = brief.business.name;
        spec.site.name = brief.business.name.slice(0, 80);
      }
      // Everything else: one note per changed field on every page; the AI edits only where it appears.
      const after = sub.data as Answers;
      const notes = spec.pages.flatMap((page) =>
        changes
          .map((c) => {
            const newFiles = c.files && Array.isArray(after[c.fieldId]) ? (after[c.fieldId] as { assetId?: string; name?: string }[]).filter((x) => x.assetId) : [];
            return {
              id: `content:${c.fieldId}:${page.slug}`,
              pageSlug: page.slug,
              sectionId: null,
              note:
                `The client's website content was edited. "${c.label}" changed from: ${c.before}\nto: ${c.after}\n` +
                `If this page shows the old value, or text based on it, update it to match the new value (keep the design, layout and tone). ` +
                (newFiles.length ? "The new files are attached: use them where the old ones were shown. " : "") +
                `If this page doesn't show it, change nothing.`,
              attachedPhotos: newFiles.map((x) => ({ assetId: x.assetId!, name: x.name ?? "photo" })),
            };
          }),
      );
      const res = await reviseDesignWithAI(spec, notes, brief);
      spec = res.spec;
      const applied = new Set(Object.entries(res.outcomes).filter(([, o]) => o.done).map(([id]) => id.split(":")[1]));
      issues = [
        ...res.issues,
        ...changes.map((c) => ({
          level: "warning" as const,
          path: "content",
          message: applied.has(c.fieldId) || c.fieldId === "business.name" ? `Content updated: ${c.label}` : `Content change not shown on any page: ${c.label} (check header/footer or add it by hand)`,
        })),
      ];
      usage = toUsage(res.usage, "content update");
    } else if (input.mode === "revise") {
      if (!useAi) throw new Error("Applying comments needs Gemini. Add GEMINI_API_KEY and AI_MODEL_DESIGN to .env.");
      if (!prev?.spec) throw new Error("No current design to revise");
      const open = await db.query.designComments.findMany({
        where: and(eq(designComments.designId, prev.id), isNull(designComments.resolvedAt), isNull(designComments.parentId), isNull(designComments.deletedAt)),
      });
      // High-priority comments first (markup.io-style priority set by the reviewer).
      const rank = { high: 0, medium: 1, low: 2, none: 3 } as const;
      open.sort((a, b) => rank[a.priority] - rank[b.priority]);
      if (open.length === 0) throw new Error("There are no open comments to apply");
      // Reviewer's attached images go to the AI with their comment (up to 3 per comment, ≤4 MB each).
      const notes = await Promise.all(
        open.map(async (c) => {
          const images: { data: Uint8Array; mediaType: string; label: string }[] = [];
          // The worker's screenshot of the pinned spot comes first: the AI sees exactly where.
          if (c.screenshot) {
            const shot = await db.query.assets.findFirst({ where: and(eq(assets.id, c.screenshot.assetId), eq(assets.projectId, project.id)) });
            if (shot) {
              try {
                images.push({ data: await getObjectBytes(shot.storageKey), mediaType: shot.mime, label: "screenshot of the pinned spot" });
              } catch {
                /* no screenshot: text only */
              }
            }
          }
          const imgs = (c.attachments ?? []).filter((a) => /^image\/(png|jpeg|webp|gif)$/.test(a.mime) && a.bytes <= 4 * 1024 * 1024).slice(0, 3);
          if (imgs.length) {
            const rows = await db.query.assets.findMany({ where: and(eq(assets.projectId, project.id), inArray(assets.id, imgs.map((a) => a.assetId))) });
            for (const r of rows) {
              try {
                images.push({ data: await getObjectBytes(r.storageKey), mediaType: r.mime, label: `reference image the reviewer attached (${r.fileName})` });
              } catch {
                /* a missing file just means the AI sees the text only */
              }
            }
          }
          const extras = [
            deviceNote(c.anchor?.viewport),
            c.screenshot ? "The first image is a screenshot of the spot: the red numbered pin marks exactly where the reviewer clicked." : "",
            c.drawing?.strokes.length ? "The reviewer also drew on the design to mark the exact spot: keep the change to that area." : "",
            (c.attachments ?? []).some((a) => a.mime === "application/pdf") ? "A PDF was attached for the design team (not readable here)." : "",
          ].filter(Boolean);
          return {
            id: c.id,
            // Attached images may also be placed in the design ("replace this photo with the attached one").
            attachedPhotos: (c.attachments ?? []).filter((a) => /^image\/(png|jpeg|webp|gif)$/.test(a.mime)).map((a) => ({ assetId: a.assetId, name: a.name })),
            pageSlug: c.pageSlug,
            sectionId: c.sectionId,
            note: `${c.priority !== "none" ? `[${c.priority.toUpperCase()} priority] ` : ""}${c.body}\n(${extras.join(" ")})`,
            images,
          };
        }),
      );
      const res = await reviseDesignWithAI(prev.spec, notes, brief);
      spec = res.spec;
      issues = [...res.issues, ...res.summary.map((s) => ({ level: "warning" as const, path: "revision", message: s }))];
      usage = toUsage(res.usage, "revision");
      // Per comment: resolved only if the AI actually applied it (with its one-line summary).
      // Comments it couldn't apply stay open and move to the new version, with the reason, so the
      // client still sees (and can change) them.
      const at = new Date();
      for (const c of open) {
        const o = res.outcomes[c.id] ?? { done: false, change: "Not changed: the AI didn't get to this comment." };
        const aiOutcome = { done: o.done, change: o.change, designId: row.id, at: at.toISOString() };
        await db
          .update(designComments)
          .set(o.done ? { resolvedAt: at, resolvedInDesignId: row.id, aiOutcome } : { designId: row.id, round: project.revisionRound, aiOutcome })
          .where(eq(designComments.id, c.id));
      }
    } else if (useAi && process.env.DESIGN_ENGINE !== "v1" && brief.clone && (input.mode === "new" || input.mode === "regenerate") && !input.onlyPage) {
      // "Keep my current website design": capture the live site, import its photos, rebuild it with new copy.
      const cap = await captureSite(brief.clone.url, brief.pages);
      if (!cap.reference.pages.length) throw new Error(`Couldn't read the current website at ${brief.clone.url}`);
      const imported = await importPhotos(project, cap.photos);
      const res = await generateDesignV2({ ...brief, photos: [...brief.photos, ...imported] }, {
        instructions: input.instructions,
        reference: cap.reference,
        stock: Boolean(process.env.PEXELS_API_KEY || process.env.UNSPLASH_ACCESS_KEY),
      });
      spec = res.spec;
      issues = [
        { level: "warning", path: "", message: `Rebuilt from the current website ${cap.reference.url}: ${cap.reference.pages.map((p) => `/${p.slug}`).join(", ")} (${imported.length} photos imported). New copy written from the CC form.` },
        ...res.issues,
      ];
      usage = toUsage(res.usage);
      clone = true;
    } else if (useAi && process.env.DESIGN_ENGINE !== "v1") {
      // Design Engine v2: Gemini designs the layouts (docs/08). History keeps clients' sites different.
      const res = await generateDesignV2(brief, {
        instructions: input.instructions,
        onlyPage: input.onlyPage,
        base: prev?.spec ?? undefined,
        history: await recentDirections(project.organizationId),
        stock: Boolean(process.env.PEXELS_API_KEY || process.env.UNSPLASH_ACCESS_KEY),
      });
      spec = res.spec;
      issues = res.issues;
      usage = toUsage(res.usage);
    } else if (useAi) {
      const res = await generateDesignWithAI(brief, { instructions: input.instructions, onlyPage: input.onlyPage, base: prev?.spec ?? undefined });
      spec = res.spec;
      issues = res.issues;
      usage = toUsage(res.usage);
    } else {
      spec = starterDesign(brief);
      const v2 = validateSpec(spec);
      issues = [
        { level: "warning", path: "", message: "Starter design (Gemini not configured) — content comes straight from the CC form." },
        ...(input.instructions ? [{ level: "warning" as const, path: "", message: "Instructions were ignored: they need Gemini." }] : []),
        ...v2.issues,
      ];
    }

    await db.transaction(async (tx) => {
      await tx.update(designs).set({ spec, issues, aiUsage: usage, status: "ready" }).where(eq(designs.id, row.id));
      if (prev) await tx.update(designs).set({ status: "superseded" }).where(eq(designs.id, prev.id));
      await tx.update(projects).set({ currentDesignId: row.id }).where(eq(projects.id, project.id));
      await writeAudit(tx, {
        organizationId: project.organizationId,
        actorType: useAi ? "ai_agent" : "system",
        actorId: null,
        action: input.mode === "revise" ? "design.revised" : input.mode === "content" ? "design.content_updated" : "design.generated",
        entityType: "project",
        entityId: project.id,
        after: { designId: row.id, version: row.version, source, pages: spec.pages.length, clone },
        meta: { mode: input.mode, instructions: input.instructions ?? null, onlyPage: input.onlyPage ?? null, usage: usage ?? null },
      });
    });
    return { ok: true, designId: row.id, usedAi: useAi, clone };
  } catch (e) {
    const error = (e as Error).message.slice(0, 1000);
    await db.update(designs).set({ status: "failed", error }).where(eq(designs.id, row.id));
    return { ok: false, error, designId: row.id };
  }
}

/** The organisation's latest design directions (newest first), so the deck avoids repeats. */
async function recentDirections(organizationId: string): Promise<Cards[]> {
  const rows = await db
    .select({ spec: designs.spec })
    .from(designs)
    .innerJoin(projects, eq(projects.id, designs.projectId))
    .where(eq(projects.organizationId, organizationId))
    .orderBy(desc(designs.createdAt))
    .limit(30);
  const seen = new Set<string>();
  const out: Cards[] = [];
  for (const r of rows) {
    const d = r.spec?.direction;
    if (!d) continue;
    const key = JSON.stringify(d.cards);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d.cards);
  }
  return out.slice(0, 5);
}

/** Renders every page at 1440 / 768 / 375 and stores full-page PNGs. */
export async function screenshotDesign({ designId }: { designId: string }): Promise<Record<string, Record<string, string>>> {
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec) throw new Error("Design not found");
  const project = await db.query.projects.findFirst({ where: eq(projects.id, d.projectId) });
  const token = signPreviewToken(d.projectId, 15 * 60);
  const browser = await chromium.launch();
  const shots: Record<string, Record<string, string>> = {};
  try {
    for (const width of SCREEN_WIDTHS) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
      for (const p of d.spec.pages) {
        await page.goto(`${APP_URL}/render/${designId}/${p.slug}?k=${encodeURIComponent(token)}`, { waitUntil: "networkidle", timeout: 45_000 });
        await page.evaluate(() => document.fonts.ready);
        const png = await page.screenshot({ fullPage: true, type: "png" });
        const key = `org/${project?.organizationId}/projects/${d.projectId}/designs/${designId}/${p.slug}-${width}.png`;
        await putObject(key, png, "image/png");
        (shots[p.slug] ??= {})[String(width)] = key;
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  await db.update(designs).set({ screenshots: shots }).where(eq(designs.id, designId));
  return shots;
}

/**
 * AI looks at its own screenshots (desktop + mobile) and fixes high/medium issues
 * in place (same design version). Returns whether the spec changed.
 */
export async function selfReviewDesign({ designId, loop }: { designId: string; loop: number }): Promise<{ changed: boolean; skipped?: string }> {
  if (!aiConfigured()) return { changed: false, skipped: "Gemini not configured" };
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec || !d.screenshots) return { changed: false, skipped: "No screenshots" };
  // Design speed (project, else agency default): "fast" skips the visual review entirely.
  const { speed } = await designSpeedFor(d.projectId);
  if (speed === "fast") {
    await db.update(designs).set({ selfReview: { loops: 0, fixed: [], remaining: [], skipped: "fast" } }).where(eq(designs.id, designId));
    return { changed: false, skipped: "Fast design speed" };
  }
  // v2 designs: per-section visual critique with keep-best (design-critic.ts).
  if (d.spec.specVersion === "2.0") {
    const { critiqueDesignV2 } = await import("./design-critic");
    return critiqueDesignV2({ designId, loop, level: speed });
  }
  const sub = await db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, d.projectId), eq(formSubmissions.isDraft, false)),
    orderBy: desc(formSubmissions.version),
  });
  const brief = buildDesignInput((sub?.data ?? {}) as Answers);

  const shots = await Promise.all(
    Object.entries(d.screenshots).map(async ([pageSlug, byWidth]) => ({
      pageSlug,
      desktop: await getObjectBytes(byWidth["1440"]!),
      mobile: await getObjectBytes(byWidth["375"]!),
    })),
  );
  const review = await selfReviewWithAI(shots, d.spec);
  const prevReview = d.selfReview ?? { loops: 0, fixed: [], remaining: [] };
  if (review.notes.length === 0) {
    await db.update(designs).set({ selfReview: { ...prevReview, loops: loop, remaining: review.all.map((i) => `${i.pageSlug}: ${i.problem}`) } }).where(eq(designs.id, designId));
    return { changed: false };
  }
  const fixed = await reviseDesignWithAI(d.spec, review.notes, brief, { fast: true });
  const usage = addUsage(d.aiUsage, "review", review.usage, fixed.usage);
  await db
    .update(designs)
    .set({
      spec: fixed.spec,
      aiUsage: usage,
      selfReview: { loops: loop, fixed: [...prevReview.fixed, ...review.notes.map((n) => `${n.pageSlug}: ${n.note}`)], remaining: [] },
    })
    .where(eq(designs.id, designId));
  return { changed: true };
}

/** Fills image placeholders with stock photos (in place, before screenshots / review). */
export async function fillDesignPhotos({ designId }: { designId: string }): Promise<{ filled: number; failed: number; provider: string | null }> {
  const { fillStockPhotos } = await import("./photos");
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec) return { filled: 0, failed: 0, provider: null };
  const spec = JSON.parse(JSON.stringify(d.spec));
  const r = await fillStockPhotos(spec, d.projectId);
  if (r.filled > 0 || r.failed > 0) {
    const why = r.filled === 0 && r.errors[0] ? ` (${r.errors[0]})` : "";
    const note = { level: "warning" as const, path: "images", message: `Stock photos: ${r.filled} added${r.provider ? ` from ${r.provider}` : ""}${r.failed ? `, ${r.failed} placeholder(s) left${why}` : ""}.` };
    await db.update(designs).set({ spec, issues: [...d.issues, note] }).where(eq(designs.id, designId));
  }
  return r;
}

/** Content changes made after a design was created: the newest submission at that time vs the latest. */
export async function contentSinceDesign(projectId: string, designCreatedAt: Date, latest: Answers) {
  const base = await db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, projectId), eq(formSubmissions.isDraft, false), lte(formSubmissions.submittedAt, designCreatedAt)),
    orderBy: desc(formSubmissions.version),
  });
  return base ? contentChanges(base.data as Answers, latest) : [];
}
