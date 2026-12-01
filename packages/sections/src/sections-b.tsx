import { Clock, Mail, MapPin, Phone, Plus, Star } from "lucide-react";
import type { Section as S } from "@acfb/design-spec";
import { Button, Container, cx, H2, H3, Img, muted, onColor, Section, SectionHead, type Bg, type RenderCtx } from "./primitives";

type Props<T extends S["type"]> = { s: Extract<S, { type: T }>; ctx: RenderCtx };

function Stars({ n }: { n: number }) {
  return (
    <div className="flex gap-0.5 text-(--c-accent)" role="img" aria-label={`${n} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} size={16} fill={i < n ? "currentColor" : "none"} />
      ))}
    </div>
  );
}

/* 8. Testimonials */
export function Testimonials({ s }: Props<"testimonials">) {
  const f = s.fields;
  const bg = s.background as Bg;
  const card = (it: (typeof f.items)[number], i: number, extra?: string) => (
    <figure key={i} className={cx("flex flex-col rounded-(--radius) border p-6", onColor(bg) ? "border-current/20 bg-white/5" : "border-(--c-border) bg-(--c-bg) shadow-sm", extra)}>
      {it.rating && <Stars n={it.rating} />}
      <blockquote className="mt-3 flex-1 text-lg leading-relaxed">“{it.quote}”</blockquote>
      <figcaption className="mt-5">
        <div className="font-semibold">{it.name}</div>
        {it.role && <div className={cx("text-sm", muted(bg))}>{it.role}</div>}
      </figcaption>
    </figure>
  );
  return (
    <Section id={s.id} type="testimonials" bg={bg}>
      <Container>
        <SectionHead title={f.title} bg={bg} />
        {s.variant === "slider" ? (
          <div className="-mx-5 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:px-8">
            {f.items.map((it, i) => card(it, i, "w-[85%] shrink-0 snap-start sm:w-[45%] lg:w-[31%]"))}
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">{f.items.map((it, i) => card(it, i))}</div>
        )}
      </Container>
    </Section>
  );
}

/* 9. Team */
export function Team({ s, ctx }: Props<"team">) {
  const f = s.fields;
  const bg = s.background as Bg;
  return (
    <Section id={s.id} type="team" bg={bg}>
      <Container>
        <SectionHead title={f.title} intro={f.intro} bg={bg} />
        <div className={cx("grid gap-8", s.variant === "cards-bio" ? "md:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-4")}>
          {f.members.map((m, i) =>
            s.variant === "cards-bio" ? (
              <div key={i} className={cx("flex flex-col gap-5 rounded-(--radius) border p-5 sm:flex-row", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg)")}>
                <Img ctx={ctx} img={m.photo ?? { alt: m.name, query: "professional portrait" }} className="w-full! shrink-0 sm:w-28!" aspect="aspect-[4/3] sm:aspect-square" />
                <div>
                  <H3>{m.name}</H3>
                  <div className={cx("text-sm font-medium", !onColor(bg) && "text-(--c-primary)")}>{m.role}</div>
                  {m.credentials && <div className={cx("mt-1 text-xs", muted(bg))}>{m.credentials}</div>}
                  {m.bio && <p className={cx("mt-3 text-sm", muted(bg))}>{m.bio}</p>}
                </div>
              </div>
            ) : (
              <div key={i} className="text-center">
                <Img ctx={ctx} img={m.photo ?? { alt: m.name, query: "professional portrait" }} aspect="aspect-[4/5]" />
                <H3 className="mt-4">{m.name}</H3>
                <div className={cx("text-sm", muted(bg))}>{m.role}</div>
                {m.credentials && <div className={cx("mt-1 text-xs", muted(bg))}>{m.credentials}</div>}
              </div>
            ),
          )}
        </div>
      </Container>
    </Section>
  );
}

/* 10. Gallery */
export function Gallery({ s, ctx }: Props<"gallery">) {
  const f = s.fields;
  const bg = s.background as Bg;
  return (
    <Section id={s.id} type="gallery" bg={bg}>
      <Container>
        {f.title && <SectionHead title={f.title} bg={bg} />}
        {s.variant === "masonry" ? (
          <div className="columns-2 gap-4 space-y-4 md:columns-3">
            {f.images.map((img, i) => (
              <div key={i} className="break-inside-avoid">
                <Img ctx={ctx} img={img} aspect={i % 3 === 0 ? "aspect-[3/4]" : i % 3 === 1 ? "aspect-square" : "aspect-[4/3]"} />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {f.images.map((img, i) => (
              <Img key={i} ctx={ctx} img={img} aspect="aspect-square" />
            ))}
          </div>
        )}
      </Container>
    </Section>
  );
}

/* 11. Menu / pricing */
export function MenuPricing({ s, ctx }: Props<"menu_pricing">) {
  const f = s.fields;
  const bg = s.background as Bg;
  if (s.variant === "pricing-tiers") {
    return (
      <Section id={s.id} type="menu_pricing" bg={bg}>
        <Container>
          <SectionHead title={f.title} intro={f.intro} bg={bg} />
          <div className="grid gap-6 md:grid-cols-3">
            {f.categories.map((c, i) => (
              <div key={i} className={cx("rounded-(--radius) border p-7", i === 1 && !onColor(bg) ? "border-(--c-primary) shadow-lg ring-2 ring-(--c-primary)" : onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg)")}>
                <H3 className="text-xl!">{c.name}</H3>
                <ul className="mt-5 space-y-4">
                  {c.items.map((it, j) => (
                    <li key={j}>
                      <div className="flex justify-between gap-4 font-medium">
                        <span>{it.name}</span>
                        {it.price && <span>{it.price}</span>}
                      </div>
                      {it.description && <p className={cx("text-sm", muted(bg))}>{it.description}</p>}
                    </li>
                  ))}
                </ul>
                <div className="mt-6">
                  <Button ctx={ctx} url="/contact" label="Get started" bg={bg} kind={i === 1 ? "primary" : "secondary"} />
                </div>
              </div>
            ))}
          </div>
        </Container>
      </Section>
    );
  }
  return (
    <Section id={s.id} type="menu_pricing" bg={bg}>
      <Container>
        <SectionHead title={f.title} intro={f.intro} bg={bg} />
        <div className="grid gap-x-16 gap-y-12 md:grid-cols-2">
          {f.categories.map((c, i) => (
            <div key={i}>
              <h3 className={cx("mb-5 border-b pb-2 font-(family-name:--font-heading) text-2xl font-bold", onColor(bg) ? "border-current/30" : "border-(--c-primary) text-(--c-primary)")}>{c.name}</h3>
              <ul className="space-y-5">
                {c.items.map((it, j) => (
                  <li key={j}>
                    <div className="flex items-baseline gap-3">
                      <span className="font-semibold">{it.name}</span>
                      <span className={cx("flex-1 border-b border-dotted", onColor(bg) ? "border-current/30" : "border-(--c-border)")} />
                      {it.price && <span className="font-semibold">{it.price}</span>}
                    </div>
                    {it.description && <p className={cx("mt-1 text-sm", muted(bg))}>{it.description}</p>}
                    {it.tags && it.tags.length > 0 && (
                      <div className="mt-1.5 flex gap-1.5">
                        {it.tags.map((t) => (
                          <span key={t} className={cx("rounded-full px-2 py-0.5 text-xs", onColor(bg) ? "bg-white/15" : "bg-(--c-surface) text-(--c-muted)")}>
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Container>
    </Section>
  );
}

/* 12. FAQ — native <details>, no JS */
export function Faq({ s }: Props<"faq">) {
  const f = s.fields;
  const bg = s.background as Bg;
  const item = (it: (typeof f.items)[number], i: number) => (
    <details key={i} className={cx("group rounded-(--radius) border px-5", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg)")}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold">
        {it.question}
        <Plus size={18} className="shrink-0 transition-transform group-open:rotate-45" />
      </summary>
      <p className={cx("pb-5", muted(bg))}>{it.answer}</p>
    </details>
  );
  if (s.variant === "two-column") {
    return (
      <Section id={s.id} type="faq" bg={bg}>
        <Container className="grid gap-12 lg:grid-cols-[1fr_2fr]">
          <div>
            <H2>{f.title}</H2>
            {f.intro && <p className={cx("mt-4 text-lg", muted(bg))}>{f.intro}</p>}
          </div>
          <div className="space-y-3">{f.items.map(item)}</div>
        </Container>
      </Section>
    );
  }
  return (
    <Section id={s.id} type="faq" bg={bg}>
      <Container narrow>
        <SectionHead title={f.title} intro={f.intro} bg={bg} />
        <div className="space-y-3">{f.items.map(item)}</div>
      </Container>
    </Section>
  );
}

/* 13. CTA banner */
export function CtaBanner({ s, ctx }: Props<"cta_banner">) {
  const f = s.fields;
  const bg = s.background as Bg;
  if (s.variant === "image-bg") {
    return (
      <section data-section-id={s.id} data-section-type="cta_banner" className="relative overflow-hidden py-(--sp-section) text-white">
        <div className="absolute inset-0">
          <Img ctx={ctx} img={f.image} aspect="h-full" className="h-full rounded-none! shadow-none!" />
        </div>
        <div className="absolute inset-0 bg-black/55" />
        <Container narrow className="relative text-center">
          <H2>{f.title}</H2>
          {f.text && <p className="mt-4 text-lg opacity-90">{f.text}</p>}
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button ctx={ctx} url={f.cta.url} label={f.cta.label} bg="dark" />
            {f.secondaryCta && <Button ctx={ctx} url={f.secondaryCta.url} label={f.secondaryCta.label} kind="secondary" bg="dark" />}
          </div>
        </Container>
      </section>
    );
  }
  return (
    <Section id={s.id} type="cta_banner" bg={bg}>
      <Container narrow className="text-center">
        <H2>{f.title}</H2>
        {f.text && <p className={cx("mt-4 text-lg", muted(bg))}>{f.text}</p>}
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button ctx={ctx} url={f.cta.url} label={f.cta.label} bg={bg} />
          {f.secondaryCta && <Button ctx={ctx} url={f.secondaryCta.url} label={f.secondaryCta.label} kind="secondary" bg={bg} />}
        </div>
      </Container>
    </Section>
  );
}

/* 14. Contact */
export function Contact({ s, ctx }: Props<"contact">) {
  const f = s.fields;
  const bg = s.background as Bg;
  const info = (
    <div className="space-y-5">
      {f.address && (
        <div className="flex gap-3">
          <MapPin className="mt-0.5 shrink-0 text-(--c-primary)" size={20} />
          <div className="whitespace-pre-line">{f.address}</div>
        </div>
      )}
      {f.phone && (
        <a href={`tel:${f.phone.replace(/[^+\d]/g, "")}`} className="flex gap-3 font-semibold">
          <Phone className="shrink-0 text-(--c-primary)" size={20} /> {f.phone}
        </a>
      )}
      {f.email && (
        <a href={`mailto:${f.email}`} className="flex gap-3">
          <Mail className="shrink-0 text-(--c-primary)" size={20} /> {f.email}
        </a>
      )}
      {f.hours.length > 0 && (
        <div className="flex gap-3">
          <Clock className="mt-0.5 shrink-0 text-(--c-primary)" size={20} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {f.hours.map((h, i) => (
              <div key={i} className="contents">
                <dt className="font-medium">{h.days}</dt>
                <dd className={muted(bg)}>{h.time}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {f.bookingUrl && (
        <div className="pt-2">
          <Button ctx={ctx} url={f.bookingUrl} label="Book online" bg={bg} />
        </div>
      )}
    </div>
  );
  const form = f.showForm && (
    <form className={cx("space-y-4 rounded-(--radius) border p-6", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg) shadow-sm")} onSubmit={undefined}>
      {["Name", "Email", "Phone"].map((l) => (
        <label key={l} className="block text-sm font-medium">
          {l}
          <input disabled className="mt-1 block w-full rounded-(--radius) border border-(--c-border) bg-(--c-bg) px-3 py-2 text-(--c-text)" />
        </label>
      ))}
      <label className="block text-sm font-medium">
        Message
        <textarea disabled rows={4} className="mt-1 block w-full rounded-(--radius) border border-(--c-border) bg-(--c-bg) px-3 py-2 text-(--c-text)" />
      </label>
      <button type="button" className="w-full rounded-(--btn-radius) bg-(--c-primary) px-6 py-3 font-semibold text-(--c-on-primary)">
        Send message
      </button>
    </form>
  );
  const map = f.showMap && (
    <div className={cx("grid aspect-[16/9] place-items-center rounded-(--radius) border text-sm", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-surface) text-(--c-muted)")}>
      <span className="flex items-center gap-2">
        <MapPin size={18} /> Map: {f.address?.split("\n")[0] ?? "location"}
      </span>
    </div>
  );
  return (
    <Section id={s.id} type="contact" bg={bg}>
      <Container>
        <SectionHead title={f.title} intro={f.intro} bg={bg} center={s.variant === "info-cards"} />
        {s.variant === "info-cards" ? (
          <>
            <div className="grid gap-6 md:grid-cols-3">
              {[
                f.phone && { icon: <Phone />, label: "Call us", value: f.phone, href: `tel:${f.phone.replace(/[^+\d]/g, "")}` },
                f.email && { icon: <Mail />, label: "Email", value: f.email, href: `mailto:${f.email}` },
                f.address && { icon: <MapPin />, label: "Visit", value: f.address, href: undefined },
              ]
                .filter(Boolean)
                .map((c, i) => {
                  const card = c as { icon: React.ReactNode; label: string; value: string; href?: string };
                  return (
                    <a key={i} href={card.href} className={cx("rounded-(--radius) border p-6 text-center", onColor(bg) ? "border-current/20" : "border-(--c-border) bg-(--c-bg)")}>
                      <div className={cx("mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full", onColor(bg) ? "bg-white/15" : "bg-(--c-primary)/10 text-(--c-primary)")}>{card.icon}</div>
                      <H3>{card.label}</H3>
                      <p className={cx("mt-1 whitespace-pre-line", muted(bg))}>{card.value}</p>
                    </a>
                  );
                })}
            </div>
            {(map || form) && <div className="mt-10 grid gap-8 md:grid-cols-2">{map}{form}</div>}
          </>
        ) : (
          <div className="grid gap-10 md:grid-cols-2">
            <div className="space-y-8">
              {info}
              {map}
            </div>
            {form}
          </div>
        )}
      </Container>
    </Section>
  );
}

/* 15. Footer (global) */
export function Footer({ s, ctx, siteName }: Props<"footer"> & { siteName: string }) {
  const f = s.fields;
  const bg = s.background as Bg;
  const year = 2026;
  const hours = f.hours ?? [];
  const hasContact = Boolean(f.address || f.phone || f.email);
  return (
    <footer data-section-id={s.id} data-section-type="footer" className={cx("py-14 md:py-16", bg === "dark" ? "bg-(--c-dark) text-(--c-on-dark)" : bg === "primary" ? "bg-(--c-primary) text-(--c-on-primary)" : "border-t border-(--c-border) bg-(--c-surface) text-(--c-text)")}>
      <Container>
        {f.cta && (
          <div className={cx("mb-12 flex flex-col gap-6 border-b pb-12 md:flex-row md:items-end md:justify-between", onColor(bg) ? "border-current/20" : "border-(--c-border)")}>
            <div className="max-w-2xl font-(family-name:--font-heading) text-3xl leading-tight font-(--display-weight) md:text-5xl">{f.ctaHeading ?? siteName}</div>
            <div className="flex flex-wrap items-center gap-4">
              <Button ctx={ctx} url={f.cta.url} label={f.cta.label} bg={bg} />
              {f.phone && (
                <a href={`tel:${f.phone.replace(/[^+\d]/g, "")}`} className="text-lg font-semibold hover:underline">
                  {f.phone}
                </a>
              )}
            </div>
          </div>
        )}
        {s.variant === "columns" ? (
          <div className="flex flex-col gap-12 lg:flex-row lg:gap-16">
            <div className="lg:max-w-xs lg:shrink-0">
              <div className="font-(family-name:--font-heading) text-2xl font-bold">{siteName}</div>
              {f.about && <p className={cx("mt-3 text-sm leading-relaxed", muted(bg))}>{f.about}</p>}
            </div>
            <div className="grid flex-1 grid-cols-2 gap-x-8 gap-y-10 md:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
            {f.columns.map((c, i) => (
              <div key={i}>
                <div className="mb-3 text-sm font-semibold uppercase tracking-wider">{c.title}</div>
                <ul className="space-y-2 text-sm">
                  {c.links.map((l, j) => (
                    <li key={j}>
                      <a href={ctx.href(l.url)} className={cx("hover:underline", muted(bg))}>
                        {l.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {hasContact && (
              <div className="col-span-2 md:col-span-1">
                <div className="mb-3 text-sm font-semibold uppercase tracking-wider">Visit</div>
                <ul className={cx("space-y-2 text-sm", muted(bg))}>
                  {f.address && <li className="whitespace-pre-line">{f.address}</li>}
                  {f.phone && (
                    <li>
                      <a href={`tel:${f.phone.replace(/[^+\d]/g, "")}`} className="hover:underline">
                        {f.phone}
                      </a>
                    </li>
                  )}
                  {f.email && (
                    <li>
                      <a href={`mailto:${f.email}`} className="break-all hover:underline">
                        {f.email}
                      </a>
                    </li>
                  )}
                </ul>
              </div>
            )}
            {hours.length > 0 && (
              <div className="col-span-2 md:col-span-1">
                <div className="mb-3 text-sm font-semibold uppercase tracking-wider">Hours</div>
                <ul className={cx("space-y-2 text-sm", muted(bg))}>
                  {hours.map((h, i) => (
                    <li key={i} className="flex justify-between gap-4">
                      <span>{h.days}</span>
                      <span className="text-right">{h.time}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="font-(family-name:--font-heading) text-xl font-bold">{siteName}</div>
            {f.about && <p className={cx("max-w-md text-sm", muted(bg))}>{f.about}</p>}
            {hasContact && (
              <p className={cx("text-sm", muted(bg))}>{[f.address?.replace(/\n/g, ", "), f.phone, f.email].filter(Boolean).join(" · ")}</p>
            )}
          </div>
        )}
        {f.social.length > 0 && (
          <div className={cx("mt-8 flex flex-wrap gap-4 text-sm font-medium", s.variant === "simple" && "justify-center")}>
            {f.social.map((so, i) => (
              <a key={i} href={so.url} className="capitalize hover:underline">
                {so.platform}
              </a>
            ))}
          </div>
        )}
        {f.disclaimer && <p className={cx("mt-8 text-xs leading-relaxed", muted(bg))}>{f.disclaimer}</p>}
        <div className={cx("mt-8 border-t pt-6 text-xs", onColor(bg) ? "border-current/20" : "border-(--c-border)", muted(bg), s.variant === "simple" && "text-center")}>
          {f.legalText ?? `© ${year} ${siteName}. All rights reserved.`}
        </div>
      </Container>
    </footer>
  );
}
