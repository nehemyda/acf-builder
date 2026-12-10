import { notFound } from "next/navigation";
import { googleFontsHref, SiteRenderer } from "@acfb/sections";
import { loadDesignForRender } from "@/lib/designs";
import { PreviewBridge } from "./bridge";
import { MotionRuntime } from "./motion";

export const metadata = { robots: { index: false } };

/** Bare site render of one design page (used inside the preview iframe and for screenshots). */
export default async function RenderPage({ params, searchParams }: PageProps<"/render/[designId]/[[...page]]">) {
  const { designId, page } = await params;
  const sp = await searchParams;
  const k = typeof sp.k === "string" ? sp.k : undefined;
  const bridge = sp.bridge === "1";
  const d = await loadDesignForRender(designId, k);
  if (!d?.spec) notFound();
  const spec = d.spec;
  const slug = page?.[0] ?? "home";
  if (!spec.pages.some((p) => p.slug === slug)) notFound();

  const qs = new URLSearchParams({ ...(k ? { k } : {}), ...(bridge ? { bridge: "1" } : {}) }).toString();
  const suffix = qs ? `?${qs}` : "";
  const href = (url: string) => {
    if (url === "/" || url === "") return `/render/${designId}/home${suffix}`;
    const m = url.match(/^\/([a-z0-9-]+)\/?$/);
    if (m && spec.pages.some((p) => p.slug === m[1])) return `/render/${designId}/${m[1]}${suffix}`;
    return url;
  };
  const assetUrl = (id: string) => `/api/assets/${id}${k ? `?k=${encodeURIComponent(k)}` : ""}`;

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href={googleFontsHref(spec.tokens)} precedence="default" />
      <MotionRuntime />
      <SiteRenderer spec={spec} pageSlug={slug} assetUrl={assetUrl} href={href} />
      {bridge && <PreviewBridge pageSlug={slug} />}
    </>
  );
}
