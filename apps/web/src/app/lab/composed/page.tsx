import { notFound } from "next/navigation";
import { EXEMPLARS, normalizeComposed } from "@acfb/ai";
import { fixTokenContrast, type Tokens } from "@acfb/design-spec";
import { ComposedSection, googleFontsHref, tokensToCssVars } from "@acfb/sections";
import { MotionRuntime } from "../../render/[designId]/[[...page]]/motion";

export const metadata = { robots: { index: false } };

/** Token sets to see the same sections under different directions. */
const THEMES: Record<string, Tokens> = {
  editorial: {
    colors: { primary: "#8a3b1e", primaryContrast: "#ffffff", secondary: "#d9b382", accent: "#2f4a3a", background: "#f7f3ec", surface: "#efe7da", text: "#1f1a16", textMuted: "#5c5248", border: "#ddd2c2", dark: "#22302a", onDark: "#f3ede3" },
    fonts: { heading: "Fraunces", body: "Figtree" }, radius: "md", spacing: "spacious", buttonStyle: "pill", imageStyle: "rounded", mood: [],
    displayWeight: "400", mask: "arch", motion: "editorial",
  },
  bold: {
    colors: { primary: "#ff5a1f", primaryContrast: "#111111", secondary: "#ffd23f", accent: "#1b1b1b", background: "#f4f2ee", surface: "#e9e6df", text: "#141414", textMuted: "#4a4a4a", border: "#d6d2c9", dark: "#141414", onDark: "#f4f2ee" },
    fonts: { heading: "Bricolage Grotesque", body: "Inter Tight" }, radius: "sm", spacing: "comfortable", buttonStyle: "solid", imageStyle: "square", mood: [],
    displayWeight: "800", mask: "cut", motion: "energetic",
  },
  clinic: {
    colors: { primary: "#1f5f8b", primaryContrast: "#ffffff", secondary: "#9fd3c7", accent: "#f2a65a", background: "#f6f9fb", surface: "#eaf1f5", text: "#12212b", textMuted: "#4b5d69", border: "#d3e0e8", dark: "#10324a", onDark: "#eef5f9" },
    fonts: { heading: "Newsreader", body: "Albert Sans" }, radius: "lg", spacing: "comfortable", buttonStyle: "pill", imageStyle: "rounded", mood: [],
    displayWeight: "500", mask: "soft", motion: "calm",
  },
  law: {
    colors: { primary: "#6b1f2a", primaryContrast: "#ffffff", secondary: "#c9b28a", accent: "#2b3a33", background: "#fbfaf7", surface: "#f1eee7", text: "#16130f", textMuted: "#55504a", border: "#dcd6cb", dark: "#1d2420", onDark: "#f1eee7" },
    fonts: { heading: "Cormorant Garamond", body: "Hanken Grotesk" }, radius: "none", spacing: "spacious", buttonStyle: "solid", imageStyle: "square", mood: [],
    displayWeight: "500", mask: "sharp", motion: "crisp",
  },
};

export default async function Lab({ searchParams }: PageProps<"/lab/composed">) {
  if (process.env.NODE_ENV === "production") notFound();
  const sp = await searchParams;
  const theme = typeof sp.t === "string" && THEMES[sp.t] ? sp.t : "editorial";
  const only = typeof sp.only === "string" ? sp.only : undefined;
  const tokens = fixTokenContrast(THEMES[theme]!).tokens;
  // Same derived color the validator adds.
  const style = tokensToCssVars(tokens) as React.CSSProperties;
  const ctx = { tokens, assetUrl: (id: string) => `/api/assets/${id}`, href: (u: string) => u };
  const list = EXEMPLARS.filter((e) => !only || e.key === only);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href={googleFontsHref(tokens)} precedence="default" />
      <MotionRuntime />
      <div style={style} className="min-h-screen bg-(--c-bg) font-(family-name:--font-body) text-(--c-text) antialiased">
        <nav className="sticky top-0 z-50 flex flex-wrap gap-3 bg-black px-4 py-2 text-xs text-white">
          {Object.keys(THEMES).map((t) => (
            <a key={t} href={`?t=${t}${only ? `&only=${only}` : ""}`} className={t === theme ? "underline" : "opacity-70"}>
              {t}
            </a>
          ))}
        </nav>
        {list.map((e) => {
          const sample = JSON.parse(JSON.stringify(e.section).replace(/‹([^›]*)›/g, (_m: string, x: string) => x.charAt(0).toUpperCase() + x.slice(1)));
          const r = normalizeComposed(sample, e.role as never, new Set());
          if (!r.fields) return <pre key={e.key}>{e.key}: {JSON.stringify(r.issues)}</pre>;
          return (
            <div key={e.key}>
              <div className="bg-black/80 px-4 py-1 font-mono text-[11px] text-white">
                {e.key} {r.issues.length ? `· ${r.issues.map((i) => i.message).join(" | ")}` : ""}
              </div>
              <ComposedSection s={{ id: e.key.replace(/-/g, "_"), type: "composed", variant: "custom", background: e.background, fields: r.fields }} ctx={ctx} />
            </div>
          );
        })}
      </div>
    </>
  );
}
