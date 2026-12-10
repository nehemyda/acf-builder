/**
 * Parity test: every exemplar section rendered by React (packages/sections) and by the
 * theme's PHP (inc/composed.php) must produce the same element tree and class lists.
 *   pnpm --filter @acfb/acf-compiler exec tsx scripts/composed-parity.ts
 * Needs Docker (php:8.3-cli) and a fresh `pnpm theme:build`.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as React from "react";
import { createElement } from "react";
// tsx compiles workspace .tsx files with the classic JSX runtime here; give it a global React.
(globalThis as { React?: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { EXEMPLARS, normalizeComposed } from "@acfb/ai";
import { fixTokenContrast, type Tokens } from "@acfb/design-spec";
import { ComposedSection } from "@acfb/sections";
import { composedRow } from "../src/payload";
import { THEME_DIR } from "../src/build-theme";

const tokens: Tokens = fixTokenContrast({
  colors: { primary: "#8a3b1e", primaryContrast: "#ffffff", secondary: "#d9b382", accent: "#2f4a3a", background: "#f7f3ec", surface: "#efe7da", text: "#1f1a16", textMuted: "#5c5248", border: "#ddd2c2", dark: "#22302a", onDark: "#f3ede3" },
  fonts: { heading: "Fraunces", body: "Figtree" }, radius: "md", spacing: "spacious", buttonStyle: "pill", imageStyle: "rounded", mood: [],
  displayWeight: "400", mask: "arch", motion: "editorial",
}).tokens;

/** tag + data-node + sorted classes for every element, in document order. */
function signature(html: string): string[] {
  const out: string[] = [];
  const re = /<([a-z0-9]+)([^>]*)>/gi;
  for (let m; (m = re.exec(html)); ) {
    const tag = m[1]!.toLowerCase();
    if (tag === "path" || tag === "circle" || tag === "rect" || tag === "line" || tag === "polyline" || tag === "polygon") continue;
    const attrs = m[2]!;
    const cls = (attrs.match(/class="([^"]*)"/)?.[1] ?? "").split(/\s+/).filter(Boolean).sort().join(" ");
    const node = attrs.match(/data-node="([^"]*)"/)?.[1] ?? "";
    const motion = attrs.match(/data-motion="([^"]*)"/)?.[1] ?? "";
    const style = (attrs.match(/style="([^"]*)"/)?.[1] ?? "").replace(/\s/g, "");
    out.push(`${tag}#${node} [${cls}] ${motion} ${style}`);
  }
  return out;
}

// Under the repo (data/ is gitignored): Colima only shares the home directory with containers.
const base = path.resolve(import.meta.dirname, "../../../data/parity");
mkdirSync(base, { recursive: true });
const dir = mkdtempSync(path.join(base, "run-"));
const rows: Record<string, unknown> = {};
const react: Record<string, string> = {};
for (const e of EXEMPLARS) {
  const sample = JSON.parse(JSON.stringify(e.section).replace(/‹([^›]*)›/g, "$1"));
  const r = normalizeComposed(sample, e.role as never, new Set());
  if (!r.fields) throw new Error(`${e.key}: ${JSON.stringify(r.issues)}`);
  const id = e.key.replace(/-/g, "_");
  react[e.key] = renderToStaticMarkup(
    createElement(ComposedSection, { s: { id, type: "composed", variant: "custom", background: e.background, fields: r.fields }, ctx: { tokens, assetUrl: (x: string) => x, href: (u: string) => u } }),
  );
  rows[e.key] = { acf_fc_layout: "composed", section_id: id, variant: "custom", background: e.background, ...composedRow(r.fields, {}) };
}
writeFileSync(path.join(dir, "rows.json"), JSON.stringify(rows));
writeFileSync(path.join(dir, "tokens.json"), JSON.stringify({ mask: tokens.mask, motion: tokens.motion }));
writeFileSync(
  path.join(dir, "run.php"),
  `<?php
require '/stubs/php-stubs.php';
function acfb_tokens() { static $t; $t ??= json_decode(file_get_contents('/work/tokens.json'), true); return $t; }
require '/theme/inc/helpers-composed-shim.php';
require '/theme/inc/composed.php';
$out = [];
foreach (json_decode(file_get_contents('/work/rows.json'), true) as $k => $row) { ob_start(); acfb_section_composed($row); $out[$k] = ob_get_clean(); }
echo json_encode($out);
`,
);
// helpers.php defines acfb_tokens() from ACF; load only the pieces composed.php needs.
writeFileSync(
  path.join(dir, "helpers-composed-shim.php"),
  `<?php
function acfb_cx(...$c) { return implode(' ', array_filter($c, fn ($x) => is_string($x) && $x !== '')); }
function acfb_e($s) { return esc_html((string) $s); }
function acfb_url($u) { return (string) $u; }
${(await import("node:fs")).readFileSync(path.join(THEME_DIR, "inc/helpers.php"), "utf8").match(/function acfb_icon[\s\S]*?\n}\n/)![0]}
`,
);
const json = execFileSync("docker", [
  "run", "--rm",
  "-v", `${THEME_DIR}:/theme-src:ro`,
  "-v", `${dir}:/work:ro`,
  "-v", `${path.resolve(import.meta.dirname)}:/stubs:ro`,
  "php:8.3-cli", "sh", "-c",
  "mkdir -p /theme/inc && cp /theme-src/inc/*.php /theme/inc/ && cp /work/helpers-composed-shim.php /theme/inc/ && php /work/run.php",
], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const php = JSON.parse(json) as Record<string, string>;

let failures = 0;
for (const key of Object.keys(react)) {
  const a = signature(react[key]!);
  const b = signature(php[key] ?? "");
  const n = Math.max(a.length, b.length);
  const diffs: string[] = [];
  for (let i = 0; i < n && diffs.length < 4; i++) if (a[i] !== b[i]) diffs.push(`  #${i}\n    react: ${a[i]}\n    php:   ${b[i]}`);
  if (diffs.length) {
    failures++;
    console.log(`✖ ${key} (${a.length} vs ${b.length} elements)\n${diffs.join("\n")}`);
  } else console.log(`✔ ${key} (${a.length} elements)`);
}
process.exitCode = failures ? 1 : 0;
