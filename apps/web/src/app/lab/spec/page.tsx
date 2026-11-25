import { readFileSync } from "node:fs";
import path from "node:path";
import { notFound } from "next/navigation";
import type { DesignSpec } from "@acfb/design-spec";
import { googleFontsHref, SiteRenderer } from "@acfb/sections";
import { signPreviewToken } from "@acfb/shared/sign";
import { MotionRuntime } from "../../render/[designId]/[[...page]]/motion";

export const metadata = { robots: { index: false } };

/** Dev only: renders a spec written by apps/worker/scripts/v2-try.ts (data/lab/<f>.json). */
export default async function LabSpec({ searchParams }: PageProps<"/lab/spec">) {
  if (process.env.NODE_ENV === "production") notFound();
  const sp = await searchParams;
  const f = typeof sp.f === "string" && /^[a-z0-9-]+$/i.test(sp.f) ? sp.f : null;
  if (!f) notFound();
  const file = path.resolve(process.cwd(), "../../data/lab", `${f}.json`);
  const { projectId, spec } = JSON.parse(readFileSync(file, "utf8")) as { projectId: string; spec: DesignSpec };
  const slug = typeof sp.p === "string" ? sp.p : "home";
  const k = signPreviewToken(projectId, 60 * 60);
  const href = (url: string) => {
    if (url === "/" || url === "") return `/lab/spec?f=${f}&p=home`;
    const m = url.match(/^\/([a-z0-9-]+)\/?$/);
    return m ? `/lab/spec?f=${f}&p=${m[1]}` : url;
  };
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href={googleFontsHref(spec.tokens)} precedence="default" />
      <MotionRuntime />
      <SiteRenderer spec={spec} pageSlug={slug} assetUrl={(id) => `/api/assets/${id}?k=${encodeURIComponent(k)}`} href={href} />
    </>
  );
}
