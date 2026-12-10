/**
 * Generates the theme's build artifacts:
 *   acf-json/*.json  — ACF field groups from the Design Spec schemas
 *   inc/icons.php    — inline Lucide SVGs
 *   assets/theme.css — Tailwind compiled from the PHP templates
 * Run: pnpm theme:build
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pageSectionsGroup, themeOptionsGroup } from "./groups";
import { iconsPhp } from "./icons";
import { composedClassesPhp, designTablesPhp, motionHeadPhp } from "./php-tables";
import { HEAD_SNIPPET } from "@acfb/sections/motion";
import { copyFileSync, readFileSync } from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const THEME_DIR = path.resolve(here, "../../../wordpress/starter-theme");

export function buildTheme(themeDir = THEME_DIR) {
  mkdirSync(path.join(themeDir, "acf-json"), { recursive: true });
  mkdirSync(path.join(themeDir, "assets"), { recursive: true });
  writeFileSync(path.join(themeDir, "acf-json/group_acfb_page_sections.json"), JSON.stringify(pageSectionsGroup(), null, 2));
  writeFileSync(path.join(themeDir, "acf-json/group_acfb_theme_options.json"), JSON.stringify(themeOptionsGroup(), null, 2));
  writeFileSync(path.join(themeDir, "inc/icons.php"), iconsPhp());
  writeFileSync(path.join(themeDir, "inc/composed-classes.php"), composedClassesPhp());
  writeFileSync(path.join(themeDir, "inc/design-tables.php"), designTablesPhp());
  // Motion runtime shared with the preview (packages/sections/assets): CSS is compiled in via
  // src/theme.css; the JS becomes a classic script that starts itself.
  const sectionsAssets = path.resolve(here, "../../sections/assets");
  copyFileSync(path.join(sectionsAssets, "motion.css"), path.join(themeDir, "src/motion.css"));
  const lines = readFileSync(path.join(sectionsAssets, "motion.js"), "utf8").split("\n");
  const from = lines.findIndex((l) => l.startsWith("export const HEAD_SNIPPET"));
  const to = lines.findIndex((l, i) => i > from && l.trimEnd().endsWith('";'));
  const js = lines.filter((_, i) => i < from || i > to).join("\n").replace(/^export function initMotion/m, "function initMotion");
  writeFileSync(path.join(themeDir, "assets/motion.js"), `/* Generated from packages/sections/assets/motion.js — do not edit. */\n${js}\ninitMotion();\n`);
  writeFileSync(path.join(themeDir, "inc/motion-head.php"), motionHeadPhp(HEAD_SNIPPET));

  const require = createRequire(import.meta.url);
  const cli = require.resolve("@tailwindcss/cli/package.json").replace(/package\.json$/, "dist/index.mjs");
  execFileSync(process.execPath, [cli, "-i", path.join(themeDir, "src/theme.css"), "-o", path.join(themeDir, "assets/theme.css"), "--minify"], {
    cwd: themeDir,
    stdio: ["ignore", "ignore", "pipe"],
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  buildTheme();
  console.log(`✔ theme built at ${THEME_DIR}`);
}
