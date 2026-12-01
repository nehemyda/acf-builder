/** Dry run of the clone capture (no AI, no DB): pnpm exec tsx scripts/clone-capture-check.mts <url> [slug:Title ...] */
import { mkdirSync, writeFileSync } from "node:fs";
import { captureSite } from "../src/clone/capture";

const [url, ...rest] = process.argv.slice(2);
if (!url) throw new Error("usage: clone-capture-check.mts <url> [slug:Title ...]");
const pages = (rest.length ? rest : ["home:Home", "about:About", "contact:Contact"]).map((p) => {
  const [slug, title] = p.split(":");
  return { slug: slug!, title: title ?? slug! };
});
const { reference, photos } = await captureSite(url, pages);
console.log(JSON.stringify({ ...reference, pages: reference.pages.map((p) => ({ slug: p.slug, url: p.url, blocks: p.blocks.map((b) => ({ i: b.index, h: b.height, bg: b.bg, outline: b.outline.slice(0, 160) })) })) }, null, 1));
console.log("photos", photos.length);
// CLONE_OUT=<dir> also writes each block screenshot there.
const dir = process.env.CLONE_OUT;
if (dir) {
  mkdirSync(dir, { recursive: true });
  for (const p of reference.pages) for (const b of p.blocks) writeFileSync(`${dir}/${p.slug}-${b.index}.png`, b.png);
}
