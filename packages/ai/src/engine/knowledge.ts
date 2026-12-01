/**
 * Loads the design knowledge base (packages/ai/knowledge) as fixed system prefixes.
 * The prefix for a call type is byte-identical across calls so Gemini's implicit
 * caching can reuse it (docs/08 §6).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../knowledge");

interface Manifest {
  version: string;
  prefixes: Record<"direction" | "page" | "section" | "critic", string[]>;
}

let manifest: Manifest | null = null;
const cache = new Map<string, string>();

function load(): Manifest {
  manifest ??= JSON.parse(readFileSync(path.join(DIR, "manifest.json"), "utf8")) as Manifest;
  return manifest;
}

/**
 * The industry blueprint (knowledge/13-industry-blueprints.md, "## <key>" blocks) for one industry,
 * or the default block. Injected into prompts for that industry only, so the cached prefixes stay identical.
 */
export function blueprint(industryKey: string): string {
  const hit = cache.get(`bp:${industryKey}`);
  if (hit) return hit;
  const md = readFileSync(path.join(DIR, "13-industry-blueprints.md"), "utf8");
  const blocks = new Map<string, string>();
  for (const part of md.split(/^## /m).slice(1)) {
    const nl = part.indexOf("\n");
    blocks.set(part.slice(0, nl).trim().toLowerCase(), part.slice(nl + 1).trim());
  }
  const out = blocks.get(industryKey.toLowerCase()) ?? blocks.get("default") ?? "";
  cache.set(`bp:${industryKey}`, out);
  return out;
}

export function knowledgeVersion(): string {
  return load().version;
}

/** The knowledge files for a call type, concatenated in manifest order. */
export function knowledge(kind: keyof Manifest["prefixes"]): string {
  const hit = cache.get(kind);
  if (hit) return hit;
  const m = load();
  const text = m.prefixes[kind].map((f) => readFileSync(path.join(DIR, f), "utf8").trim()).join("\n\n---\n\n");
  const out = `# ACF Builder design knowledge base v${m.version}\n\n${text}`;
  cache.set(kind, out);
  return out;
}
