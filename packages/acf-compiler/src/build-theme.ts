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

const here = path.dirname(fileURLToPath(import.meta.url));
export const THEME_DIR = path.resolve(here, "../../../wordpress/starter-theme");

export function buildTheme(themeDir = THEME_DIR) {
  mkdirSync(path.join(themeDir, "acf-json"), { recursive: true });
  mkdirSync(path.join(themeDir, "assets"), { recursive: true });
  writeFileSync(path.join(themeDir, "acf-json/group_acfb_page_sections.json"), JSON.stringify(pageSectionsGroup(), null, 2));
  writeFileSync(path.join(themeDir, "acf-json/group_acfb_theme_options.json"), JSON.stringify(themeOptionsGroup(), null, 2));
  writeFileSync(path.join(themeDir, "inc/icons.php"), iconsPhp());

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
