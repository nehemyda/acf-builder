/**
 * QA suite (Phase 4, docs/02 §4 QAWorkflow).
 * Visual parity vs the approved preview, accessibility (axe), Lighthouse,
 * SEO basics, links, contact form → Mailpit, PHP/console errors, leftover placeholders.
 */
import AxeBuilder from "@axe-core/playwright";
import lighthouse from "lighthouse";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { chromium, type Browser, type Page } from "playwright";
import { and, db, designs, eq, projects, qaRuns, siteEnvironments, sites, type QaCheck } from "@acfb/db";
import { signPreviewToken } from "@acfb/shared/sign";
import { putObject } from "../storage";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
export const QA_WIDTHS = [1440, 768, 375] as const;

/** Visual thresholds (% of pixels that differ from the approved preview). */
const VISUAL_WARN = 0.5;
const VISUAL_FAIL = 2;

export async function startQaRun({ projectId, actorId }: { projectId: string; actorId?: string | null }): Promise<{ runId: string }> {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (!site) throw new Error("No site to test");
  const env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) });
  if (!env?.designId) throw new Error("The site has not been built yet");
  const [row] = await db.insert(qaRuns).values({ projectId, environmentId: env.id, designId: env.designId, triggeredBy: actorId ?? null }).returning();
  return { runId: row!.id };
}

async function step(runId: string, s: string | null) {
  await db.update(qaRuns).set({ currentStep: s }).where(eq(qaRuns.id, runId));
}

function pngDiff(a: PNG, b: PNG) {
  const w = Math.max(a.width, b.width);
  const h = Math.max(a.height, b.height);
  const pad = (img: PNG) => {
    const o = new PNG({ width: w, height: h });
    o.data.fill(255);
    PNG.bitblt(img, o, 0, 0, img.width, img.height, 0, 0);
    return o;
  };
  const A = pad(a);
  const B = pad(b);
  const diff = new PNG({ width: w, height: h });
  const n = pixelmatch(A.data, B.data, diff.data, w, h, { threshold: 0.1 });
  return { pct: (n / (w * h)) * 100, diff };
}

async function screenshot(browser: Browser, url: string, width: number, collect?: { errors: string[]; failed: string[] }) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  if (collect) {
    page.on("console", (m) => m.type() === "error" && collect.errors.push(m.text().slice(0, 200)));
    page.on("response", (r) => r.status() >= 400 && collect.failed.push(`${r.status()} ${r.url().slice(0, 160)}`));
  }
  await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "*{transition:none!important;animation:none!important}" });
  const png = await page.screenshot({ fullPage: true });
  await page.close();
  return png;
}

export async function runQaChecks({ runId }: { runId: string }): Promise<{ passed: boolean; summary: { pass: number; warning: number; fail: number } }> {
  const run = await db.query.qaRuns.findFirst({ where: eq(qaRuns.id, runId) });
  if (!run) throw new Error("QA run not found");
  const env = await db.query.siteEnvironments.findFirst({ where: eq(siteEnvironments.id, run.environmentId) });
  const project = await db.query.projects.findFirst({ where: eq(projects.id, run.projectId) });
  const design = run.designId ? await db.query.designs.findFirst({ where: eq(designs.id, run.designId) }) : undefined;
  if (!env || !project || !design?.spec) throw new Error("QA run is missing its site or design");

  const checks: QaCheck[] = [];
  const add = (c: Omit<QaCheck, "id">) => checks.push({ id: `${c.category}-${checks.length}`, ...c });
  const keyBase = `org/${project.organizationId}/projects/${project.id}/qa/${runId}`;
  const token = signPreviewToken(project.id, 30 * 60);
  const pages = design.spec.pages.map((p) => ({ slug: p.slug, title: p.title, path: p.slug === "home" ? "/" : `/${p.slug}/` }));
  const debugPort = 9300 + Math.floor(Math.random() * 600);
  const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP *.acfb.localhost 127.0.0.1", `--remote-debugging-port=${debugPort}`] });
  const scores: Record<string, number[]> = {};

  try {
    /* 1. Visual parity + runtime errors */
    for (const p of pages) {
      await step(runId, `Visual check: ${p.title}`);
      const collect = { errors: [] as string[], failed: [] as string[] };
      for (const width of QA_WIDTHS) {
        const [prev, live] = await Promise.all([
          screenshot(browser, `${APP_URL}/render/${design.id}/${p.slug}?k=${encodeURIComponent(token)}`, width),
          screenshot(browser, `${env.url}${p.path}?acfb_screenshot=1`, width, width === 1440 ? collect : undefined),
        ]);
        const a = PNG.sync.read(prev);
        const b = PNG.sync.read(live);
        const { pct, diff } = pngDiff(a, b);
        const level = pct > VISUAL_FAIL ? "fail" : pct > VISUAL_WARN ? "warning" : "pass";
        const files: Record<string, string> = {};
        const siteKey = `${keyBase}/${p.slug}-${width}-site.png`;
        await putObject(siteKey, live, "image/png");
        files.site = siteKey;
        if (level !== "pass") {
          const diffKey = `${keyBase}/${p.slug}-${width}-diff.png`;
          await putObject(diffKey, PNG.sync.write(diff), "image/png");
          files.diff = diffKey;
        }
        add({
          category: "visual",
          page: p.slug,
          viewport: width,
          level,
          title: `Matches approved design (${width}px)`,
          detail: `${pct.toFixed(2)}% of pixels differ${a.height !== b.height ? ` · height ${b.height}px vs ${a.height}px in the design` : ""}`,
          value: Math.round(pct * 100) / 100,
          files,
        });
      }
      const ownHost = new URL(env.url).host;
      const failedOwn = collect.failed.filter((f) => f.includes(ownHost));
      add({
        category: "errors",
        page: p.slug,
        viewport: null,
        level: failedOwn.length ? "fail" : collect.errors.length ? "warning" : "pass",
        title: "No broken requests or console errors",
        detail: [...failedOwn, ...collect.errors].slice(0, 5).join(" · ") || undefined,
      });
    }

    /* 2. Accessibility (axe) + SEO basics + links + placeholders, per page at desktop */
    const links = new Map<string, Set<string>>();
    const a11y = new Map<string, { impact: string; help: string; pages: Set<string>; nodes: number }>();
    // axe needs pages created from an explicit browser context.
    const axeCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    for (const p of pages) {
      await step(runId, `Accessibility & SEO: ${p.title}`);
      const page = await axeCtx.newPage();
      await page.goto(`${env.url}${p.path}`, { waitUntil: "networkidle" });
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of axe.violations) {
        const cur = a11y.get(v.id) ?? { impact: v.impact ?? "minor", help: v.help, pages: new Set<string>(), nodes: 0 };
        cur.pages.add(p.slug);
        cur.nodes += v.nodes.length;
        a11y.set(v.id, cur);
      }
      await seoChecks(page, p, add);
      const html = await page.content();
      const needs = [...new Set(html.match(/\[\[NEEDS CONTENT:[^\]]*\]\]/g) ?? [])];
      add({
        category: "content",
        page: p.slug,
        viewport: null,
        level: needs.length ? "warning" : "pass",
        title: "No missing-content placeholders",
        detail: needs.length ? `${needs.length}: ${needs.slice(0, 4).map((n) => n.slice(17, -2).trim()).join("; ")}` : undefined,
        value: needs.length,
      });
      const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? ""));
      for (const h of hrefs) (links.get(h) ?? links.set(h, new Set()).get(h)!).add(p.slug);
      await page.close();
    }
    await axeCtx.close();
    if (a11y.size === 0) add({ category: "accessibility", page: null, viewport: null, level: "pass", title: "No WCAG 2.1 AA violations found (axe)" });
    for (const [id, v] of a11y) {
      add({
        category: "accessibility",
        page: [...v.pages].join(", "),
        viewport: null,
        level: v.impact === "critical" || v.impact === "serious" ? "fail" : "warning",
        title: v.help,
        detail: `${id} · ${v.impact} · ${v.nodes} element(s) on ${[...v.pages].join(", ")}`,
      });
    }

    /* 3. Links */
    await step(runId, "Checking links");
    await linkChecks(browser, env.url, links, add);

    /* 4. Contact form → Mailpit */
    const contact = design.spec.pages.find((p) => p.sections.some((s) => s.type === "contact" && (s.fields as { showForm?: boolean }).showForm));
    if (contact) {
      await step(runId, "Submitting contact form");
      await formCheck(browser, `${env.url}/${contact.slug === "home" ? "" : `${contact.slug}/`}`, runId, contact.slug, add);
    }

    /* 5. Lighthouse (mobile), every page */
    for (const p of pages) {
      await step(runId, `Lighthouse: ${p.title}`);
      const run = () =>
        lighthouse(`${env.url}${p.path}`, {
          port: debugPort,
          output: "json",
          logLevel: "error",
          onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
          formFactor: "mobile",
          screenEmulation: { mobile: true, width: 375, height: 812, deviceScaleFactor: 2, disabled: false },
          throttlingMethod: "simulate",
        });
      // Lighthouse sometimes loses its page ("Session closed"): retry once, then report a warning
      // instead of failing the whole QA run.
      let r: Awaited<ReturnType<typeof run>> | undefined;
      let lhError = "";
      for (let attempt = 0; attempt < 2 && !r?.lhr; attempt++) {
        try {
          r = await run();
        } catch (e) {
          lhError = (e as Error).message.slice(0, 160);
        }
      }
      const lhr = r?.lhr;
      if (!lhr) {
        add({ category: "performance", page: p.slug, viewport: 375, level: "warning", title: "Lighthouse could not run", detail: lhError || "No report" });
        continue;
      }
      for (const [k, c] of Object.entries(lhr.categories)) (scores[k] ??= []).push(Math.round((c.score ?? 0) * 100));
      const perf = Math.round((lhr.categories.performance?.score ?? 0) * 100);
      add({
        category: "performance",
        page: p.slug,
        viewport: 375,
        level: perf < 50 ? "fail" : perf < 90 ? "warning" : "pass",
        title: "Lighthouse performance (mobile)",
        detail: `Score ${perf} · LCP ${lhr.audits["largest-contentful-paint"]?.displayValue ?? "?"} · CLS ${lhr.audits["cumulative-layout-shift"]?.displayValue ?? "?"} · TBT ${lhr.audits["total-blocking-time"]?.displayValue ?? "?"}`,
        value: perf,
      });
      const bp = Math.round((lhr.categories["best-practices"]?.score ?? 0) * 100);
      if (bp < 90) add({ category: "performance", page: p.slug, viewport: 375, level: "warning", title: "Lighthouse best practices", detail: `Score ${bp}`, value: bp });
      // SEO audits that fail (staging is intentionally "noindex", so is-crawlable is skipped).
      const seoFails = (lhr.categories.seo?.auditRefs ?? [])
        .map((ref) => lhr.audits[ref.id])
        .filter((a) => a && a.id !== "is-crawlable" && a.score !== null && a.score < 1 && a.scoreDisplayMode !== "notApplicable");
      for (const a of seoFails) add({ category: "seo", page: p.slug, viewport: null, level: "warning", title: `Lighthouse SEO: ${a!.title}`, detail: a!.displayValue });
    }
  } finally {
    await browser.close();
    await step(runId, null);
  }

  const summary = {
    pass: checks.filter((c) => c.level === "pass").length,
    warning: checks.filter((c) => c.level === "warning").length,
    fail: checks.filter((c) => c.level === "fail").length,
    scores: Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Math.round(v.reduce((s, x) => s + x, 0) / v.length)])),
  };
  const passed = summary.fail === 0;
  await db.update(qaRuns).set({ checks, summary, status: passed ? "passed" : "failed", finishedAt: new Date() }).where(eq(qaRuns.id, runId));
  return { passed, summary };
}

export async function failQaRun({ runId, error }: { runId: string; error: string }) {
  await db.update(qaRuns).set({ status: "error", error, currentStep: null, finishedAt: new Date() }).where(eq(qaRuns.id, runId));
}

/* ---------------- helpers ---------------- */

type Add = (c: Omit<QaCheck, "id">) => void;

async function seoChecks(page: Page, p: { slug: string }, add: Add) {
  const info = await page.evaluate(() => ({
    title: document.title,
    description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
    h1: document.querySelectorAll("h1").length,
    lang: document.documentElement.lang,
    viewport: Boolean(document.querySelector('meta[name="viewport"]')),
    imgsNoAlt: [...document.querySelectorAll("img")].filter((i) => !i.getAttribute("alt")).length,
  }));
  const problems: string[] = [];
  const warnings: string[] = [];
  if (!info.title) problems.push("missing <title>");
  else if (info.title.length > 65) warnings.push(`title is ${info.title.length} characters (aim for ≤ 65)`);
  if (!info.description) warnings.push("missing meta description");
  else if (info.description.length < 50 || info.description.length > 170) warnings.push(`meta description is ${info.description.length} characters (aim for 50–170)`);
  if (info.h1 !== 1) (info.h1 === 0 ? problems : warnings).push(`${info.h1} <h1> headings (should be exactly 1)`);
  if (!info.lang) warnings.push("missing lang attribute");
  if (!info.viewport) problems.push("missing viewport meta (not mobile-friendly)");
  if (info.imgsNoAlt) problems.push(`${info.imgsNoAlt} image(s) without alt text`);
  add({
    category: "seo",
    page: p.slug,
    viewport: null,
    level: problems.length ? "fail" : warnings.length ? "warning" : "pass",
    title: "SEO basics (title, description, H1, alt text)",
    detail: [...problems, ...warnings].join(" · ") || `“${info.title}”`,
  });
}

async function linkChecks(browser: Browser, siteUrl: string, links: Map<string, Set<string>>, add: Add) {
  const ctx = await browser.newContext();
  const site = new URL(siteUrl);
  const broken: string[] = [];
  const badFormat: string[] = [];
  const external: string[] = [];
  let internalOk = 0;
  for (const [href, onPages] of links) {
    const where = ` (on ${[...onPages].join(", ")})`;
    if (href.startsWith("tel:")) {
      if (href.replace(/[^\d]/g, "").length < 7) badFormat.push(`${href}${where}`);
      continue;
    }
    if (href.startsWith("mailto:")) {
      if (!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(href)) badFormat.push(`${href}${where}`);
      continue;
    }
    if (href.startsWith("#") || href === "") continue;
    let u: URL;
    try {
      u = new URL(href, siteUrl);
    } catch {
      badFormat.push(`${href}${where}`);
      continue;
    }
    if (u.host === site.host) {
      const r = await ctx.request.get(u.toString(), { maxRedirects: 5, timeout: 20_000 }).catch(() => null);
      if (!r || r.status() >= 400) broken.push(`${u.pathname} → ${r?.status() ?? "no response"}${where}`);
      else internalOk++;
    } else if (/^https?:/.test(u.protocol)) {
      external.push(u.toString());
    }
  }
  await ctx.close();
  add({
    category: "links",
    page: null,
    viewport: null,
    level: broken.length ? "fail" : "pass",
    title: "Internal links work",
    detail: broken.length ? broken.slice(0, 8).join(" · ") : `${internalOk} internal link(s) OK`,
  });
  add({
    category: "links",
    page: null,
    viewport: null,
    level: badFormat.length ? "fail" : "pass",
    title: "Phone and email links are valid",
    detail: badFormat.length ? badFormat.slice(0, 6).join(" · ") : undefined,
  });
  if (external.length) add({ category: "links", page: null, viewport: null, level: "pass", title: "External links listed (not checked locally)", detail: [...new Set(external)].slice(0, 6).join(" · ") });
}

async function formCheck(browser: Browser, url: string, runId: string, slug: string, add: Add) {
  const page = await browser.newPage();
  const marker = `QA-${runId.slice(0, 8)}`;
  try {
    await page.goto(url, { waitUntil: "networkidle" });
    const form = page.locator('form[action*="admin-post.php"]').first();
    await form.locator('input[name="name"]').fill(`QA Bot ${marker}`);
    await form.locator('input[name="email"]').fill("qa-bot@acfb.localhost");
    await form.locator('input[name="phone"]').fill("5125550100");
    await form.locator('textarea[name="message"]').fill(`Automated QA test message ${marker}.`);
    await Promise.all([page.waitForURL(/sent=1/, { timeout: 20_000 }), form.locator('button[type="submit"]').click()]);
    let found = false;
    for (let i = 0; i < 10 && !found; i++) {
      const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(marker)}`).then((r) => r.json()).catch(() => null);
      found = (res?.messages_count ?? res?.total ?? 0) > 0;
      if (!found) await new Promise((r) => setTimeout(r, 1000));
    }
    add({ category: "forms", page: slug, viewport: null, level: found ? "pass" : "fail", title: "Contact form sends an email", detail: found ? "Submission delivered (Mailpit)" : "Form submitted, but no email arrived within 10s" });
  } catch (e) {
    add({ category: "forms", page: slug, viewport: null, level: "fail", title: "Contact form sends an email", detail: (e as Error).message.slice(0, 200) });
  } finally {
    await page.close();
  }
}
