/**
 * Dev: run the v2 visual critique loop on a lab spec (data/lab/<name>.json, rendered at /lab/spec).
 *   pnpm --filter @acfb/worker exec tsx --env-file=../../.env scripts/critique-try.ts <name>
 * Writes the improved spec to data/lab/<name>-critiqued.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildDesignInput } from "@acfb/ai";
import type { Answers } from "@acfb/industries";
import { and, db, desc, eq, formSubmissions, pool } from "@acfb/db";
import { critiqueSpec } from "../src/design-critic";

const name = process.argv[2] ?? "goldenfork-2";
const dir = path.resolve(import.meta.dirname, "../../../data/lab");
const src = JSON.parse(readFileSync(path.join(dir, `${name}.json`), "utf8"));
const out = `${name}-critiqued`;
const write = (spec: unknown) => writeFileSync(path.join(dir, `${out}.json`), JSON.stringify({ ...src, spec }));
write(src.spec);
const sub = await db.query.formSubmissions.findFirst({
  where: and(eq(formSubmissions.projectId, src.projectId), eq(formSubmissions.isDraft, false)),
  orderBy: desc(formSubmissions.version),
});
const t0 = Date.now();
const r = await critiqueSpec({
  spec: src.spec,
  input: buildDesignInput(sub!.data as Answers),
  url: (slug) => `http://localhost:3000/lab/spec?f=${out}&p=${slug}`,
  save: async (s) => write(s),
  log: (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`),
});
write(r.spec);
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s · changed=${r.changed}`);
console.log("fixed:", r.fixed);
console.log("remaining:", r.remaining);
await pool.end();
