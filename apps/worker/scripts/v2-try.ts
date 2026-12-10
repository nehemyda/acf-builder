/**
 * Dev: run Design Engine v2 for a project's latest CC form WITHOUT touching the
 * project (no design row, no status change). Writes data/lab/<name>.json, viewable at
 * http://localhost:3000/lab/spec?f=<name>
 *   pnpm --filter @acfb/worker exec tsx --env-file=../../.env scripts/v2-try.ts <projectId> <name> [seed]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildDesignInput, generateDesignV2 } from "@acfb/ai";
import type { Answers } from "@acfb/industries";
import { and, db, desc, eq, formSubmissions, pool } from "@acfb/db";
import { fillStockPhotos } from "../src/photos";

const [projectId, name = "try", seedArg] = process.argv.slice(2);
if (!projectId) throw new Error("usage: v2-try.ts <projectId> <name> [seed]");
const sub = await db.query.formSubmissions.findFirst({
  where: and(eq(formSubmissions.projectId, projectId), eq(formSubmissions.isDraft, false)),
  orderBy: desc(formSubmissions.version),
});
if (!sub) throw new Error("No submitted form");
const input = buildDesignInput(sub.data as Answers);
const t0 = Date.now();
const res = await generateDesignV2(input, {
  seed: seedArg ? Number(seedArg) : undefined,
  stock: Boolean(process.env.PEXELS_API_KEY || process.env.UNSPLASH_ACCESS_KEY),
  onStep: (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`),
});
console.log(`generated in ${((Date.now() - t0) / 1000).toFixed(0)}s`, res.usage);
console.log("issues:", res.issues.map((i) => i.message));
const photos = await fillStockPhotos(res.spec, projectId);
console.log("photos:", photos.filled, "filled,", photos.failed, "failed", photos.errors.slice(0, 2));
const dir = path.resolve(import.meta.dirname, "../../../data/lab");
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ projectId, spec: res.spec, issues: res.issues }, null, 1));
console.log(`→ http://localhost:3000/lab/spec?f=${name}`);
await pool.end();
