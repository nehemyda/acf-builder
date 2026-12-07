/**
 * Visual critique loop for Design Engine v2 sections (docs/08 §5):
 *   render each composed section (1440 + 390) → automatic checks → Gemini critique (rubric)
 *   → revise failing sections (weakest dimensions, append-only "fixed" list)
 *   → re-render → pairwise judge in BOTH orders → keep the revision only on a double win.
 * At most 2 rounds; the best version so far is always what remains.
 *
 * Cost controls (a full 6-page review once cost ~$6.50):
 *  - critic + judge think "low" (thinking is billed as output); the reviser keeps full thinking;
 *  - screenshots: desktop at 0.75x (1080px wide), mobile at 1x;
 *  - every Home section is reviewed; on other pages only sections failing an automatic check;
 *  - judge once (old vs new); the reverse order runs only to confirm a win;
 *  - a spending cap per run (REVIEW_BUDGET_USD, default $1.50): no new AI work once reached.
 */
import { chromium, type Browser, type Page } from "playwright";
import {
  buildDesignInput,
  critiqueSection,
  factSheet,
  judgePair,
  passes,
  reviseComposed,
  Session,
  weakest,
  type AiUsageTotals,
  type CheckResult,
  type SectionShots,
} from "@acfb/ai";
import { validateSpec, type DesignSpec, type Section } from "@acfb/design-spec";
import type { Answers } from "@acfb/industries";
import { signPreviewToken } from "@acfb/shared/sign";
import { and, db, designs, desc, eq, formSubmissions } from "@acfb/db";
import { estimateCost } from "@acfb/db/usage";
import { addUsage } from "./design-activities";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
const MAX_ROUNDS = 2;
const REVIEW_BUDGET_USD = Number(process.env.REVIEW_BUDGET_USD ?? 1.5);

/** Review depth per design speed ("fast" skips the review before it gets here). */
export const REVIEW_LEVELS: Record<"standard" | "best", { rounds: number; budgetUsd: number }> = {
  standard: { rounds: 1, budgetUsd: Math.min(0.6, REVIEW_BUDGET_USD) },
  best: { rounds: MAX_ROUNDS, budgetUsd: REVIEW_BUDGET_USD },
};

type Composed = Section<"composed">;
interface Target {
  page: string;
  pageTitle: string;
  s: Composed;
}

/**
 * Automatic, deterministic checks inside one rendered section (run in the browser).
 * Plain JS source (not a TS function): tsx/esbuild would inject helpers like __name
 * that don't exist in the page.
 */
const CHECKS_JS = `(sid) => {
  const sec = document.querySelector('[data-section-id="' + sid + '"]');
  if (!sec) return [{ name: "rendered", ok: false, detail: "section not found" }];
  const vw = document.documentElement.clientWidth;
  const visible = (e) => !e.closest('[aria-hidden="true"]') && e.offsetParent !== null;
  const nodeOf = (e) => (e.closest("[data-node]") ? e.closest("[data-node]").getAttribute("data-node") : e.tagName);
  const texts = Array.from(sec.querySelectorAll("h1,h2,h3,p,li,blockquote,figcaption,a")).filter(visible);
  const out = [];
  const off = texts.filter((e) => {
    if (e.closest(".group.relative.flex.overflow-hidden")) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.right > vw + 1 || r.left < -1);
  });
  out.push({ name: "text inside the viewport", ok: off.length === 0, detail: off.slice(0, 3).map((e) => nodeOf(e) + ' "' + (e.textContent || "").slice(0, 30) + '"').join(", ") });
  const clipped = texts.filter((e) => /^H[1-3]$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2);
  out.push({ name: "headings not clipped", ok: clipped.length === 0, detail: clipped.slice(0, 3).map(nodeOf).join(", ") });
  const overlaps = [];
  for (let i = 0; i < texts.length && overlaps.length < 3; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 4 && h > 4) { overlaps.push(nodeOf(a) + " x " + nodeOf(b)); break; }
    }
  }
  out.push({ name: "no overlapping text", ok: overlaps.length === 0, detail: overlaps.join(", ") });
  const small = Array.from(sec.querySelectorAll("a")).filter(visible).filter((a) => {
    const r = a.getBoundingClientRect();
    return vw < 768 && r.height > 0 && r.height < 40 && !a.closest("p,li");
  });
  out.push({ name: "tap targets >= 44px on mobile", ok: small.length === 0, detail: small.slice(0, 3).map((a) => '"' + (a.textContent || "").slice(0, 20) + '"').join(", ") });
  const h = sec.getBoundingClientRect().height;
  out.push({ name: "section height reasonable", ok: h < (vw < 768 ? 4200 : 2600), detail: Math.round(h) + "px" });
  return out;
}`;

async function sectionChecks(page: Page, id: string): Promise<CheckResult[]> {
  return page.evaluate(`(${CHECKS_JS})(${JSON.stringify(id)})`) as Promise<CheckResult[]>;
}

async function shoot(browser: Browser, url: (slug: string) => string, targets: Target[]) {
  const shots = new Map<string, SectionShots>();
  const checks = new Map<string, CheckResult[]>();
  const pages = [...new Set(targets.map((t) => t.page))];
  // Image tokens grow with pixels: 1440 layout shot at 0.75x (1080px), phone at 1x (390px).
  for (const [width, dsf, key] of [[1440, 0.75, "desktop"], [390, 1, "mobile"]] as const) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: dsf });
    const page = await ctx.newPage();
    for (const slug of pages) {
      await page.goto(url(slug), { waitUntil: "networkidle", timeout: 60_000 });
      await page.evaluate("document.fonts.ready");
      for (const t of targets.filter((x) => x.page === slug)) {
        const loc = page.locator(`[data-section-id="${t.s.id}"]`);
        if ((await loc.count()) === 0) continue;
        const png = await loc.screenshot({ type: "png", animations: "disabled" });
        const cur = shots.get(t.s.id) ?? ({} as SectionShots);
        cur[key] = new Uint8Array(png);
        shots.set(t.s.id, cur);
        const c = await sectionChecks(page, t.s.id);
        checks.set(t.s.id, [...(checks.get(t.s.id) ?? []), ...c.map((x) => ({ ...x, name: `${key}: ${x.name}` }))]);
      }
    }
    await ctx.close();
  }
  return { shots, checks };
}

function composedTargets(spec: DesignSpec): Target[] {
  return spec.pages.flatMap((p) => p.sections.filter((s): s is Composed => s.type === "composed").map((s) => ({ page: p.slug, pageTitle: p.title, s })));
}

function replaceSection(spec: DesignSpec, id: string, fields: Composed["fields"]): DesignSpec {
  const next: DesignSpec = JSON.parse(JSON.stringify(spec));
  for (const p of next.pages) {
    const i = p.sections.findIndex((s) => s.id === id);
    if (i >= 0) p.sections[i] = { ...(p.sections[i] as Composed), fields };
  }
  return next;
}

export async function critiqueDesignV2({ designId, loop, level = "best" }: { designId: string; loop: number; level?: keyof typeof REVIEW_LEVELS }): Promise<{ changed: boolean; skipped?: string }> {
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec) return { changed: false, skipped: "No spec" };
  const sub = await db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, d.projectId), eq(formSubmissions.isDraft, false)),
    orderBy: desc(formSubmissions.version),
  });
  const token = signPreviewToken(d.projectId, 60 * 60);
  const r = await critiqueSpec({
    spec: d.spec,
    input: buildDesignInput((sub?.data ?? {}) as Answers),
    url: (slug) => `${APP_URL}/render/${designId}/${slug}?k=${encodeURIComponent(token)}`,
    save: async (s) => {
      await db.update(designs).set({ spec: s }).where(eq(designs.id, designId));
    },
    fixedBefore: d.selfReview?.fixed ?? [],
    ...REVIEW_LEVELS[level],
  });
  await db
    .update(designs)
    .set({ selfReview: { loops: loop, fixed: r.fixed.slice(-40), remaining: r.remaining.slice(0, 30) }, aiUsage: addUsage(d.aiUsage, "review", ...r.usage) })
    .where(eq(designs.id, designId));
  // Revisions can add new images: fill them now (photos were filled before the review).
  if (r.changed) {
    const { fillDesignPhotos } = await import("./design-activities");
    await fillDesignPhotos({ designId }).catch(() => undefined);
  }
  return { changed: r.changed };
}

export interface CritiqueRun {
  spec: DesignSpec;
  input: ReturnType<typeof buildDesignInput>;
  /** Page URL to render a page of the CURRENT saved spec. */
  url: (slug: string) => string;
  /** Persists a spec so url() renders it. */
  save: (spec: DesignSpec) => Promise<void>;
  fixedBefore?: string[];
  log?: (m: string) => void;
  /** Critique → revise → judge rounds (default 2). */
  rounds?: number;
  /** Spending cap for this run (default REVIEW_BUDGET_USD). */
  budgetUsd?: number;
}

/** The loop itself (works on any saved spec: a design row, or a lab file). */
export async function critiqueSpec(
  run: CritiqueRun,
): Promise<{ changed: boolean; spec: DesignSpec; fixed: string[]; remaining: string[]; scores: Record<string, unknown>; usage: AiUsageTotals[] }> {
  const { input, save } = run;
  const log = run.log ?? (() => {});
  const rounds = run.rounds ?? MAX_ROUNDS;
  const budget = run.budgetUsd ?? REVIEW_BUDGET_USD;
  // Critic and judge only score and compare: low thinking. Pro judges too: Flash's pairwise picks
  // disagreed with the rubric critic in testing. The reviser redesigns, so it keeps full thinking.
  const ai = new Session({ thinking: "low" });
  const judge = new Session({ thinking: "low" });
  const reviser = new Session();
  const spent = () => [ai.usage, judge.usage, reviser.usage].reduce((n, u) => n + estimateCost(u.model, u.inputTokens, u.outputTokens), 0);
  const overBudget = () => {
    const over = spent() >= budget;
    if (over) log(`review budget reached ($${spent().toFixed(2)} of $${budget}): keeping the best version so far`);
    return over;
  };
  const facts = factSheet(input);
  let spec: DesignSpec = run.spec;
  const fixed: string[] = [...(run.fixedBefore ?? [])];
  const remaining: string[] = [];
  const scores: Record<string, unknown> = {};

  const browser = await chromium.launch();
  let changed = false;
  try {
    let open = composedTargets(spec);
    let { shots, checks } = await shoot(browser, run.url, open);
    // Home sets the style for the whole site: review all of it. Elsewhere only what fails a check.
    open = open.filter((t) => t.page === "home" || (checks.get(t.s.id) ?? []).some((c) => !c.ok));
    log(`reviewing ${open.length} section(s)`);

    for (let round = 0; round < rounds && open.length; round++) {
      if (overBudget()) break;
      // 1. Critique every open section (4 at a time).
      const crit = new Map<string, Awaited<ReturnType<typeof critiqueSection>>>();
      for (let i = 0; i < open.length && !overBudget(); i += 4) {
        await Promise.all(
          open.slice(i, i + 4).map(async (t) => {
            const sh = shots.get(t.s.id);
            if (!sh?.desktop || !sh.mobile) return;
            try {
              const c = await critiqueSection(ai, spec, t.s, sh, checks.get(t.s.id) ?? [], fixed.filter((f) => f.startsWith(t.s.id)), facts);
              crit.set(t.s.id, c);
              const failedChecks = (checks.get(t.s.id) ?? []).filter((x) => !x.ok).map((x) => x.name);
              scores[`${t.s.id}#${round}`] = { ...c.scores, failedChecks };
              log(`round ${round + 1} · ${t.page}/${t.s.fields.name}: ${JSON.stringify(c.scores)}${failedChecks.length ? ` · failed: ${failedChecks.join(", ")}` : ""}`);
            } catch {
              /* critic failure → leave the section as is */
            }
          }),
        );
      }
      const failing = open.filter((t) => {
        const c = crit.get(t.s.id);
        return c && !passes(c, checks.get(t.s.id) ?? []);
      });
      if (!failing.length) break;

      // 2. Revise failing sections toward their weakest dimensions + failed checks.
      const candidates = new Map<string, Composed["fields"]>();
      for (let i = 0; i < failing.length && !overBudget(); i += 4) {
        await Promise.all(
          failing.slice(i, i + 4).map(async (t) => {
            const c = crit.get(t.s.id)!;
            const failed = (checks.get(t.s.id) ?? []).filter((x) => !x.ok).map((x) => `Fix the automatic check "${x.name}" (${x.detail ?? ""})`);
            const notes = [
              ...failed,
              ...c.issues.map((x) => `[${x.severity}] ${x.node}: ${x.problem} → ${x.fix}`),
              `Weakest dimensions to improve: ${weakest(c).join(", ")} (scores ${JSON.stringify(c.scores)})`,
            ];
            const r = await reviseComposed(reviser, spec, t.s.fields, t.s.background, notes, {
              pageTitle: t.pageTitle,
              photos: input.photos.map((p) => `${p.assetId} (${p.tag ?? "other"}: ${p.name})`),
              photoIds: new Set(input.photos.map((p) => p.assetId)),
              links: spec.pages.map((p) => (p.slug === "home" ? "/" : `/${p.slug}`)),
            });
            if (r.fields) candidates.set(t.s.id, r.fields);
          }),
        );
      }
      if (!candidates.size) break;

      // 3. Render candidates (in place), judge pairwise in both orders, keep only double wins.
      const before = spec;
      let trial = spec;
      for (const [id, f] of candidates) trial = replaceSection(trial, id, f);
      const v = validateSpec(JSON.parse(JSON.stringify(trial)));
      if (!v.ok || !v.spec) break;
      await save(v.spec);
      const revisedTargets = composedTargets(v.spec).filter((t) => candidates.has(t.s.id));
      const after = await shoot(browser, run.url, revisedTargets);

      let kept = before;
      const nextOpen: Target[] = [];
      await Promise.all(
        revisedTargets.map(async (t) => {
          const a = shots.get(t.s.id);
          const b = after.shots.get(t.s.id);
          if (!a?.desktop || !a.mobile || !b?.desktop || !b.mobile) return;
          const oldFailedChecks = (checks.get(t.s.id) ?? []).filter((x) => !x.ok).length;
          const newFailedChecks = (after.checks.get(t.s.id) ?? []).filter((x) => !x.ok).length;
          let win = false;
          if (newFailedChecks < oldFailedChecks) win = true; // fixing a measured defect always counts
          else if (newFailedChecks === oldFailedChecks) {
            try {
              // Old = A, new = B. Only a win is confirmed in the swapped order (position bias);
              // a loss or tie needs no second opinion.
              const r1 = await judgePair(judge, a, b, t.s.fields.name);
              win = r1 === "B" && (await judgePair(judge, b, a, t.s.fields.name)) === "A";
            } catch {
              win = false;
            }
          }
          const c = crit.get(t.s.id);
          log(`  ${t.s.fields.name}: revision ${win ? "KEPT" : "discarded"}`);
          if (win) {
            kept = replaceSection(kept, t.s.id, candidates.get(t.s.id)!);
            fixed.push(`${t.s.id}: ${(c?.issues ?? []).map((x) => x.problem).join("; ").slice(0, 200)}`);
            shots.set(t.s.id, b);
            checks.set(t.s.id, after.checks.get(t.s.id) ?? []);
            nextOpen.push({ ...t, s: composedTargets(kept).find((x) => x.s.id === t.s.id)!.s });
          } else if (c) {
            remaining.push(`${t.pageTitle} › ${t.s.fields.name}: ${c.issues.map((x) => x.problem).join("; ").slice(0, 200)}`);
          }
        }),
      );
      spec = kept;
      await save(spec);
      changed = changed || nextOpen.length > 0;
      open = nextOpen;
      ({ shots, checks } = { shots, checks });
    }
  } finally {
    await browser.close();
  }

  log(`review spent ~$${spent().toFixed(2)}`);
  return { changed, spec, fixed, remaining, scores, usage: [ai.usage, judge.usage, reviser.usage] };
}
