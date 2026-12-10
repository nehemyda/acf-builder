import { Menu, Phone } from "lucide-react";
import type { Section as S } from "@acfb/design-spec";
import { Button, Container, cx, Eyebrow, H2, H3, Icon, Img, muted, onColor, Section, SectionHead, type Bg, type RenderCtx } from "./primitives";

type Props<T extends S["type"]> = { s: Extract<S, { type: T }>; ctx: RenderCtx };

/* 1. Header (global) */
export function Header({
  s,
  ctx,
  pages,
  currentSlug,
  logoUrl,
  allowOverlay = true,
}: Props<"header"> & { pages: { slug: string; title: string }[]; currentSlug: string; logoUrl?: string; allowOverlay?: boolean }) {
  const f = s.fields;
  const bg = s.background as Bg;
  // A transparent header needs a dark/photo top section; otherwise white text would vanish (same rule in PHP).
  const overlay = s.variant === "transparent-over-hero" && allowOverlay;
  const logo = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt={f.logoText} className="h-10 w-auto max-w-[180px] object-contain" />
  ) : (
    <span className="font-(family-name:--font-heading) text-xl font-bold tracking-tight">{f.logoText}</span>
  );
  const nav = pages.map((p) => (
    <a
      key={p.slug}
      href={ctx.href(p.slug === "home" ? "/" : `/${p.slug}`)}
      className={cx("whitespace-nowrap text-sm font-medium hover:opacity-100", p.slug === currentSlug ? "opacity-100" : "opacity-75")}
    >
      {p.title}
    </a>
  ));
  const right = (
    <div className="hidden items-center gap-4 lg:flex">
      {f.showPhone && f.phone && (
        <a href={`tel:${f.phone.replace(/[^+\d]/g, "")}`} className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold">
          <Phone size={16} /> {f.phone}
        </a>
      )}
      {f.cta && <Button ctx={ctx} url={f.cta.url} label={f.cta.label} bg={overlay ? "dark" : bg} />}
    </div>
  );
  const mobile = (
    <details className="relative lg:hidden">
      <summary className="list-none cursor-pointer p-2" aria-label="Menu">
        <Menu size={24} />
      </summary>
      <div className="absolute right-0 z-50 mt-2 flex w-56 flex-col gap-3 rounded-(--radius) bg-(--c-bg) p-4 text-(--c-text) shadow-xl">
        {nav}
        {f.cta && <Button ctx={ctx} url={f.cta.url} label={f.cta.label} bg="background" />}
      </div>
    </details>
  );

  return (
    <header
      data-section-id={s.id}
      data-section-type="header"
      className={cx(
        "z-40 w-full",
        overlay ? "absolute inset-x-0 top-0 text-white" : cx("sticky top-0 border-b border-(--c-border)", bg === "primary" ? "bg-(--c-primary) text-(--c-on-primary)" : "bg-(--c-bg)/95 text-(--c-text) backdrop-blur"),
      )}
    >
      <Container className={cx("flex h-18 items-center gap-6", s.variant === "centered" && "lg:flex-col lg:h-auto lg:py-4 lg:gap-3")}>
        <a href={ctx.href("/")} className="shrink-0">
          {logo}
        </a>
        <nav className={cx("hidden flex-1 items-center gap-5 lg:flex xl:gap-6", s.variant === "centered" ? "justify-center" : "justify-end")}>{nav}</nav>
        <div className="ml-auto lg:ml-0">{right}</div>
        <div className="ml-auto lg:hidden">{mobile}</div>
      </Container>
    </header>
  );
}

/* 2. Hero */
export function Hero({ s, ctx }: Props<"hero">) {
  const f = s.fields;
  const bg = s.background as Bg;
  const ctas = (
    <div className="mt-8 flex flex-wrap gap-3">
      <Button ctx={ctx} url={f.primaryCta.url} label={f.primaryCta.label} bg={s.variant === "full-bg-image" ? "dark" : bg} />
      {f.secondaryCta && <Button ctx={ctx} url={f.secondaryCta.url} label={f.secondaryCta.label} kind="secondary" bg={s.variant === "full-bg-image" ? "dark" : bg} />}
    </div>
  );
  const heading = <h1 className="font-(family-name:--font-heading) text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">{f.headline}</h1>;

  if (s.variant === "full-bg-image") {
    return (
      <section data-section-id={s.id} data-section-type="hero" className="relative flex min-h-[620px] items-center overflow-hidden text-white">
        <div className="absolute inset-0">
          <Img ctx={ctx} img={f.image} aspect="h-full" className="h-full rounded-none! shadow-none!" />
        </div>
        <div className="absolute inset-0 bg-black" style={{ opacity: (f.overlayOpacity ?? 45) / 100 }} />
        <Container className="relative py-32">
          <div className="max-w-2xl">
            {f.eyebrow && <Eyebrow bg="dark">{f.eyebrow}</Eyebrow>}
            {heading}
            <p className="mt-6 text-lg opacity-90 sm:text-xl">{f.subheadline}</p>
            {ctas}
          </div>
        </Container>
      </section>
    );
  }
  if (s.variant === "centered-text") {
    return (
      <Section id={s.id} type="hero" bg={bg} className="pt-[calc(var(--sp-section)*1.4)]">
        <Container narrow className="text-center">
          {f.eyebrow && <Eyebrow bg={bg}>{f.eyebrow}</Eyebrow>}
          {heading}
          <p className={cx("mx-auto mt-6 max-w-2xl text-lg sm:text-xl", muted(bg))}>{f.subheadline}</p>
          <div className="flex justify-center">{ctas}</div>
        </Container>
        {f.image && (
          <Container className="mt-14">
            <Img ctx={ctx} img={f.image} aspect="aspect-[16/7]" />
          </Container>
        )}
      </Section>
    );
  }
  return (
    <Section id={s.id} type="hero" bg={bg}>
      <Container className="grid items-center gap-12 lg:grid-cols-2">
        <div>
          {f.eyebrow && <Eyebrow bg={bg}>{f.eyebrow}</Eyebrow>}
          {heading}
          <p className={cx("mt-6 text-lg sm:text-xl", muted(bg))}>{f.subheadline}</p>
          {ctas}
        </div>
        <Img ctx={ctx} img={f.image} aspect="aspect-[5/4]" />
      </Container>
    </Section>
  );
}

/* 3. Trust bar */
export function TrustBar({ s }: Props<"trust_bar">) {
  const f = s.fields;
  const bg = s.background as Bg;
  return (
    <Section id={s.id} type="trust_bar" bg={bg} className="py-10!">
      <Container>
        {f.title && <p className={cx("mb-6 text-center text-sm font-semibold uppercase tracking-wider", muted(bg))}>{f.title}</p>}
        <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-5">
          {f.items.map((it, i) =>
            s.variant === "badges-text" ? (
              <div key={i} className={cx("flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium", onColor(bg) ? "border-current/30" : "border-(--c-border) bg-(--c-bg)")}>
                <Icon name={it.icon} size={16} className={onColor(bg) ? "" : "text-(--c-primary)"} /> {it.label}
              </div>
            ) : (
              <div key={i} className={cx("flex items-center gap-2 text-base font-semibold", muted(bg))}>
                <Icon name={it.icon} size={22} /> {it.label}
              </div>
            ),
          )}
        </div>
      </Container>
    </Section>
  );
}

/* 4. Features grid */
export function FeaturesGrid({ s }: Props<"features_grid">) {
  const f = s.fields;
  const bg = s.background as Bg;
  const cols = s.variant === "icons-4col" ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <Section id={s.id} type="features_grid" bg={bg}>
      <Container>
        <SectionHead title={f.title} intro={f.intro} bg={bg} />
        <div className={cx("grid gap-6", cols)}>
          {f.items.map((it, i) => (
            <div
              key={i}
              className={cx(
                s.variant === "cards" && cx("rounded-(--radius) border p-6", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg) shadow-sm"),
                s.variant !== "cards" && "text-center sm:text-left",
              )}
            >
              <div
                className={cx(
                  "mb-4 inline-grid h-12 w-12 place-items-center rounded-(--radius)",
                  onColor(bg) ? "bg-white/15" : "bg-(--c-primary)/10 text-(--c-primary)",
                )}
              >
                <Icon name={it.icon} />
              </div>
              <H3>{it.title}</H3>
              <p className={cx("mt-2", muted(bg))}>{it.text}</p>
            </div>
          ))}
        </div>
      </Container>
    </Section>
  );
}

/* 5. Services list */
export function ServicesList({ s, ctx }: Props<"services_list">) {
  const f = s.fields;
  const bg = s.background as Bg;
  if (s.variant === "list-with-price") {
    return (
      <Section id={s.id} type="services_list" bg={bg}>
        <Container narrow>
          <SectionHead title={f.title} intro={f.intro} bg={bg} />
          <div className={cx("divide-y rounded-(--radius) border", onColor(bg) ? "divide-current/20 border-current/20" : "divide-(--c-border) border-(--c-border) bg-(--c-bg)")}>
            {f.items.map((it, i) => (
              <div key={i} className="flex items-start justify-between gap-6 p-5">
                <div>
                  <H3>{it.link ? <a href={ctx.href(it.link)} className="hover:underline">{it.title}</a> : it.title}</H3>
                  <p className={cx("mt-1 text-sm", muted(bg))}>{it.text}</p>
                </div>
                {it.price && <div className="shrink-0 font-semibold">{it.price}</div>}
              </div>
            ))}
          </div>
        </Container>
      </Section>
    );
  }
  if (s.variant === "alternating-rows") {
    return (
      <Section id={s.id} type="services_list" bg={bg}>
        <Container>
          <SectionHead title={f.title} intro={f.intro} bg={bg} />
          <div className="space-y-16">
            {f.items.map((it, i) => (
              <div key={i} className="grid items-center gap-10 md:grid-cols-2">
                <div className={cx(i % 2 === 1 && "md:order-2")}>
                  <Img ctx={ctx} img={it.image ?? { alt: it.title, query: it.title }} />
                </div>
                <div>
                  <H2 className="text-2xl! sm:text-3xl!">{it.title}</H2>
                  <p className={cx("mt-4 text-lg", muted(bg))}>{it.text}</p>
                  {it.price && <p className="mt-4 font-semibold">{it.price}</p>}
                  {it.link && (
                    <a href={ctx.href(it.link)} className={cx("mt-4 inline-block font-semibold underline-offset-4 hover:underline", !onColor(bg) && "text-(--c-primary)")}>
                      Learn more →
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Container>
      </Section>
    );
  }
  return (
    <Section id={s.id} type="services_list" bg={bg}>
      <Container>
        <SectionHead title={f.title} intro={f.intro} bg={bg} />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {f.items.map((it, i) => (
            <div key={i} className={cx("flex flex-col overflow-hidden rounded-(--radius) border", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg) shadow-sm")}>
              <Img ctx={ctx} img={it.image ?? { alt: it.title, query: it.title }} className="rounded-none! shadow-none!" aspect="aspect-[16/10]" />
              <div className="flex flex-1 flex-col p-6">
                <H3>{it.title}</H3>
                <p className={cx("mt-2 flex-1", muted(bg))}>{it.text}</p>
                <div className="mt-4 flex items-center justify-between">
                  {it.price && <span className="font-semibold">{it.price}</span>}
                  {it.link && (
                    <a href={ctx.href(it.link)} className={cx("text-sm font-semibold hover:underline", !onColor(bg) && "text-(--c-primary)")}>
                      Learn more →
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Container>
    </Section>
  );
}

/* 6. About split */
export function AboutSplit({ s, ctx }: Props<"about_split">) {
  const f = s.fields;
  const bg = s.background as Bg;
  return (
    <Section id={s.id} type="about_split" bg={bg}>
      <Container className="grid items-center gap-12 md:grid-cols-2">
        <div className={cx(s.variant === "image-right" && "md:order-2")}>
          <Img ctx={ctx} img={f.image} aspect="aspect-[4/5]" />
        </div>
        <div>
          {f.eyebrow && <Eyebrow bg={bg}>{f.eyebrow}</Eyebrow>}
          <H2>{f.title}</H2>
          <div className={cx("mt-5 space-y-4 text-lg", muted(bg))}>
            {f.text.split(/\n{2,}/).map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>
          {f.bullets.length > 0 && (
            <ul className="mt-6 space-y-3">
              {f.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span className={cx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full", onColor(bg) ? "bg-white/20" : "bg-(--c-primary) text-(--c-on-primary)")}>
                    <Icon name="check" size={14} />
                  </span>
                  <span className="font-medium">{b}</span>
                </li>
              ))}
            </ul>
          )}
          {f.cta && (
            <div className="mt-8">
              <Button ctx={ctx} url={f.cta.url} label={f.cta.label} bg={bg} />
            </div>
          )}
        </div>
      </Container>
    </Section>
  );
}

/* 7. Stats */
export function Stats({ s }: Props<"stats">) {
  const f = s.fields;
  const bg = s.background as Bg;
  return (
    <Section id={s.id} type="stats" bg={bg}>
      <Container>
        {f.title && <SectionHead title={f.title} bg={bg} />}
        <div className={cx("grid gap-6", f.items.length === 4 ? "grid-cols-2 lg:grid-cols-4" : f.items.length === 3 ? "sm:grid-cols-3" : "grid-cols-2")}>
          {f.items.map((it, i) => (
            <div
              key={i}
              className={cx(
                "text-center",
                s.variant === "cards" && cx("rounded-(--radius) border p-8", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg)"),
              )}
            >
              <div
                className={cx(
                  "font-(family-name:--font-heading) font-bold break-words",
                  // Long values (e.g. "24/7", "15,000+") get a smaller size so they never overflow the card.
                  it.value.length > 5 ? "text-2xl sm:text-3xl" : "text-4xl sm:text-5xl",
                  !onColor(bg) && "text-(--c-primary)",
                )}
              >
                {it.value}
              </div>
              <div className={cx("mt-2 font-medium", muted(bg))}>{it.label}</div>
            </div>
          ))}
        </div>
      </Container>
    </Section>
  );
}
