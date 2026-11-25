/**
 * Time + Gemini tokens + estimated cost per website (same numbers as the admin Usage page).
 *   pnpm usage               (all projects)
 *   pnpm usage <projectId>
 * Logic and prices: packages/db/src/usage.ts.
 */
import { pool } from "@acfb/db";
import { projectUsage, usagePrices } from "@acfb/db/usage";

const fmtN = (n: number) => n.toLocaleString("en-US");
const fmtT = (ms: number) => (ms <= 0 ? "—" : `${Math.floor(ms / 60000)}m ${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}s`);
const usd = (n: number) => `$${n.toFixed(2)}`;

const p = usagePrices();
console.log(`Prices per 1M tokens — Pro: $${p.pro.in} in / $${p.pro.out} out · Flash: $${p.flash.in} in / $${p.flash.out} out (estimate; check your Google AI Studio billing)`);
for (const u of await projectUsage({ projectId: process.argv[2] })) {
  console.log(`\n■ ${u.name}  (${u.status})`);
  console.log(`  Time  design (AI + review): ${fmtT(u.designMs)}   build + QA: ${fmtT(u.buildMs)}   machine total: ${fmtT(u.designMs + u.buildMs)}${u.waitMs > 0 ? `   (+ ${fmtT(u.waitMs)} waiting for approvals)` : ""}`);
  console.log(`  ${"step".padEnd(28)}${"calls".padStart(7)}${"input".padStart(12)}${"output".padStart(12)}${"cost".padStart(9)}`);
  for (const r of u.rows) console.log(`  ${r.label.padEnd(28)}${String(r.calls).padStart(7)}${fmtN(r.input).padStart(12)}${fmtN(r.output).padStart(12)}${usd(r.cost).padStart(9)}`);
  console.log(`  ${"TOTAL".padEnd(28)}${String(u.total.calls).padStart(7)}${fmtN(u.total.input).padStart(12)}${fmtN(u.total.output).padStart(12)}${usd(u.total.cost).padStart(9)}`);
  if (u.reviewMissing) console.log("  note: the visual review's tokens were not recorded for this design (made before review tracking).");
}
await pool.end();
