import type { CSSProperties } from "react";
import { isScrim, type DesignSpec, type PageSectionT } from "@acfb/design-spec";
import type { RenderCtx } from "./primitives";
import { AboutSplit, FeaturesGrid, Header, Hero, ServicesList, Stats, TrustBar } from "./sections-a";
import { Contact, CtaBanner, Faq, Footer, Gallery, MenuPricing, Team, Testimonials } from "./sections-b";
import { tokensToCssVars } from "./tokens";
import { ComposedSection } from "./composed";

export function SectionView({ s, ctx }: { s: PageSectionT; ctx: RenderCtx }) {
  switch (s.type) {
    case "hero":
      return <Hero s={s} ctx={ctx} />;
    case "trust_bar":
      return <TrustBar s={s} ctx={ctx} />;
    case "features_grid":
      return <FeaturesGrid s={s} ctx={ctx} />;
    case "services_list":
      return <ServicesList s={s} ctx={ctx} />;
    case "about_split":
      return <AboutSplit s={s} ctx={ctx} />;
    case "stats":
      return <Stats s={s} ctx={ctx} />;
    case "testimonials":
      return <Testimonials s={s} ctx={ctx} />;
    case "team":
      return <Team s={s} ctx={ctx} />;
    case "gallery":
      return <Gallery s={s} ctx={ctx} />;
    case "menu_pricing":
      return <MenuPricing s={s} ctx={ctx} />;
    case "faq":
      return <Faq s={s} ctx={ctx} />;
    case "cta_banner":
      return <CtaBanner s={s} ctx={ctx} />;
    case "contact":
      return <Contact s={s} ctx={ctx} />;
    case "composed":
      return <ComposedSection s={s} ctx={ctx} />;
  }
}

/**
 * Can the header sit transparently over this page's first section? Only when that section is
 * dark (v1 full-image hero, dark/primary background, or a composed photo with a scrim).
 * Mirror: acfb_page_allows_overlay() in wordpress/starter-theme/inc/helpers.php.
 */
export function pageAllowsOverlay(page: DesignSpec["pages"][number]): boolean {
  const first = page.sections[0];
  if (!first) return false;
  if (first.type === "hero") return first.variant === "full-bg-image";
  if (first.type === "composed") return first.background === "dark" || first.background === "primary" || first.fields.nodes.some((n) => n.type === "image" && isScrim(n.variant));
  return false;
}

/** Renders one page of a site from its Design Spec. Pure server component. */
export function SiteRenderer({
  spec,
  pageSlug,
  assetUrl,
  href,
}: {
  spec: DesignSpec;
  pageSlug: string;
  assetUrl: RenderCtx["assetUrl"];
  href: RenderCtx["href"];
}) {
  const page = spec.pages.find((p) => p.slug === pageSlug) ?? spec.pages[0]!;
  const ctx: RenderCtx = { tokens: spec.tokens, assetUrl, href };
  const style = tokensToCssVars(spec.tokens) as CSSProperties;
  return (
    <div style={style} className="min-h-screen bg-(--c-bg) font-(family-name:--font-body) text-(--c-text) antialiased">
      <Header
        s={spec.global.header}
        ctx={ctx}
        pages={spec.pages.map((p) => ({ slug: p.slug, title: p.title }))}
        currentSlug={page.slug}
        allowOverlay={pageAllowsOverlay(page)}
        logoUrl={spec.site.logoAssetId ? assetUrl(spec.site.logoAssetId) : undefined}
      />
      <main>
        {page.sections.map((s) => (
          <SectionView key={s.id} s={s} ctx={ctx} />
        ))}
      </main>
      <Footer s={spec.global.footer} ctx={ctx} siteName={spec.site.name} />
    </div>
  );
}
