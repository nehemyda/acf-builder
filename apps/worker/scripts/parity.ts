/**
 * Parity check: approved preview (/render) vs WordPress site, per page × width.
 * Usage: tsx --env-file=../../.env scripts/parity.ts <projectId> [outDir]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { and, db, designs, eq, pool, projects, siteEnvironments, sites } from "@acfb/db";
import { signPreviewToken } from "@acfb/shared/sign";

const [projectId, out = "/tmp/acfb-parity"] = process.argv.slice(2);
const APP = process.env.APP_URL ?? "http://localhost:3000";
const p = await db.query.projects.findFirst({ where: eq(projects.id, projectId!) });
const d = await db.query.designs.findFirst({ where: eq(designs.id, p!.approvedDesignId!) });
const s = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId!) });
const env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, s!.id), eq(siteEnvironments.name, "staging")) });
const token = signPreviewToken(projectId!, 600);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP *.acfb.localhost 127.0.0.1`] });
const shot = async (url: string, width: number) => {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "*{transition:none!important;animation:none!important}" });
  const buf = await page.screenshot({ fullPage: true });
  await page.close();
  return PNG.sync.read(buf);
};
const results: string[] = [];
for (const pg of d!.spec!.pages) {
  for (const width of [1440, 375]) {
    const a = await shot(`${APP}/render/${d!.id}/${pg.slug}?k=${encodeURIComponent(token)}`, width);
    const b = await shot(`${env!.url}${pg.slug === "home" ? "/" : `/${pg.slug}/`}?acfb_screenshot=1`, width);
    const w = Math.max(a.width, b.width), h = Math.max(a.height, b.height);
    const pad = (img: PNG) => { const o = new PNG({ width: w, height: h }); o.data.fill(255); PNG.bitblt(img, o, 0, 0, img.width, img.height, 0, 0); return o; };
    const A = pad(a), B = pad(b), diff = new PNG({ width: w, height: h });
    const n = pixelmatch(A.data, B.data, diff.data, w, h, { threshold: 0.1 });
    const pct = (n / (w * h)) * 100;
    writeFileSync(path.join(out, `${pg.slug}-${width}-diff.png`), PNG.sync.write(diff));
    results.push(`${pg.slug.padEnd(10)} ${String(width).padEnd(5)} preview ${a.height}px · wp ${b.height}px · diff ${pct.toFixed(2)}%`);
  }
}
await browser.close();
console.log(results.join("\n"));
await pool.end();
