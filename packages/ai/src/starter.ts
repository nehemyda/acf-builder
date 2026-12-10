/**
 * Starter design — deterministic, no AI. Builds a valid Design Spec from the
 * CC form + industry preset. Used when Gemini isn't configured, as a demo
 * fallback, and as the skeleton the AI improves on.
 *
 * Never invents facts: missing content becomes "[[NEEDS CONTENT: …]]".
 */
import type { DesignSpec, ImageRef, PageSectionT, Section, Tokens } from "@acfb/design-spec";
import { validateSpec } from "@acfb/design-spec";
import type { DesignInput, Photo } from "./input";
import { fontsForStyle, PRESETS, type IndustryPreset } from "./presets";

const N = (what: string) => `[[NEEDS CONTENT: ${what}]]`;
const clip = (s: string | undefined, max: number) => (s && s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s);

/** Cycles through client photos by tag before falling back to stock queries. */
class PhotoPicker {
  private used = new Set<string>();
  constructor(private photos: Photo[]) {}
  pick(tags: string[], query: string, alt: string): ImageRef {
    const want = tags.map((t) => t.toLowerCase());
    const match =
      this.photos.find((p) => !this.used.has(p.assetId) && want.includes((p.tag ?? "").toLowerCase())) ??
      this.photos.find((p) => !this.used.has(p.assetId));
    if (match) {
      this.used.add(match.assetId);
      return { assetId: match.assetId, alt };
    }
    return { query, alt };
  }
}

function tokensFor(input: DesignInput, preset: IndustryPreset): Tokens {
  const [c1, c2, c3] = input.brand.colors;
  return {
    colors: {
      ...preset.colors,
      ...(c1 ? { primary: c1 } : {}),
      ...(c2 ? { secondary: c2 } : {}),
      ...(c3 ? { accent: c3 } : {}),
    },
    fonts: fontsForStyle(input.brand.style, preset.fonts),
    radius: preset.radius,
    spacing: "comfortable",
    buttonStyle: preset.buttonStyle,
    imageStyle: preset.imageStyle,
    mood: input.brand.style.length ? input.brand.style.slice(0, 3) : preset.mood,
  };
}

/**
 * The site's main button (header, closing CTA) follows the client's main goal from the CC form
 * ("goals.main"), not just the industry: a walk-in café that wants visits gets "Get directions",
 * not "Reserve a table".
 */
/** The closing line used on the CTA band and above the footer. */
export function closingLine(b: DesignInput["business"]): string {
  const line =
    b.industry === "law"
      ? "Talk to an attorney today"
      : b.industry === "restaurant"
        ? "Come hungry. Leave happy."
        : b.industry === "spa"
          ? "Make time to slow down."
          : b.industry === "trades"
            ? "Need it fixed? We'll be there."
            : b.industry === "nonprofit"
              ? "Your gift goes to work today."
              : `Ready to visit ${b.name}?`;
  return line.slice(0, 80);
}

export function primaryCta(input: DesignInput, hasContact: boolean): { label: string; url: string } {
  const g = input.goals.main;
  const b = input.business;
  const contact = hasContact ? "/contact" : "/";
  const booking = b.industry === "law" ? "Free consultation" : b.industry === "restaurant" ? "Reserve a table" : b.industry === "spa" ? "Book a treatment" : b.industry === "trades" ? "Get a free estimate" : b.industry === "nonprofit" ? "Donate now" : "Book appointment";
  switch (g) {
    case "bookings":
      return { label: input.goals.bookingUrl ? (b.industry === "restaurant" ? "Reserve a table" : "Book now") : booking, url: input.goals.bookingUrl ?? contact };
    case "online_orders":
      return input.goals.bookingUrl ? { label: "Order online", url: input.goals.bookingUrl } : { label: "Order now", url: contact };
    case "phone_calls":
      if (b.phone) return { label: `Call ${b.phone}`.slice(0, 30), url: `tel:${b.phone.replace(/[^+\d]/g, "")}` };
      return { label: "Call us", url: contact };
    case "visit_location":
      if (b.address) {
        const q = encodeURIComponent(`${b.name}, ${b.address.replace(/\n+/g, ", ")}`);
        return { label: "Get directions", url: `https://www.google.com/maps/search/?api=1&query=${q}`.slice(0, 300) };
      }
      return { label: "Visit us", url: contact };
    case "donations": {
      const url = typeof input.industry["nonprofit.donateUrl"] === "string" ? (input.industry["nonprofit.donateUrl"] as string) : undefined;
      return { label: "Donate now", url: url ?? input.goals.bookingUrl ?? (slugs(input).has("donate") ? "/donate" : contact) };
    }
    case "contact_form_leads":
      return { label: b.industry === "law" ? "Free consultation" : "Get in touch", url: contact };
    default:
      return { label: booking, url: contact };
  }
}

const slugs = (input: DesignInput) => new Set(input.pages.map((p) => p.slug));

export function starterDesign(input: DesignInput): DesignSpec {
  const preset = PRESETS[input.business.industry] ?? PRESETS.dental!;
  const photos = new PhotoPicker(input.photos);
  const b = input.business;
  const slugs = new Set(input.pages.map((p) => p.slug));
  const cta = primaryCta(input, slugs.has("contact"));
  const contactUrl = slugs.has("contact") ? "/contact" : "/";
  let seq = 0;
  const id = (t: string) => `sec_${t}_${++seq}`;

  const services =
    input.services.length > 0
      ? input.services.slice(0, 9).map((s) => ({
          title: clip(s.name, 60)!,
          text: clip(s.description, 200) ?? N(`description of ${s.name}`),
          price: clip(s.price, 30),
          image: photos.pick(["product", "other"], `${s.name} ${b.industryLabel}`, s.name),
        }))
      : [1, 2, 3].map((i) => ({ title: N(`service ${i} name`).slice(0, 60), text: N(`service ${i} description`), image: { query: `${b.industryLabel} service`, alt: "Service" } as ImageRef }));

  const team = input.team.slice(0, 12).map((m) => ({
    name: clip(m.name, 60)!,
    role: clip(m.role, 60) ?? "",
    bio: clip(m.bio, 300),
    credentials: clip(m.credentials, 120),
    photo: photos.pick(["team"], "professional portrait", m.name),
  }));

  const testimonials = input.testimonials.slice(0, 6).map((t) => ({
    quote: clip(t.quote, 300)!,
    name: clip(t.name, 60) ?? "Client",
    role: clip(t.source, 60),
    rating: t.rating && t.rating >= 1 && t.rating <= 5 ? Math.round(t.rating) : undefined,
  }));

  const faqs = input.faqs.slice(0, 10).map((f) => ({ question: clip(f.question, 140)!, answer: clip(f.answer, 400) ?? N(`answer to "${f.question}"`) }));

  const usps = input.goals.usps.slice(0, 6);
  const icons = ["check", "star", "shield-check", "clock", "heart", "award"] as const;

  function fields(type: PageSectionT["type"], variant: string, pageTitle: string, isHome: boolean): PageSectionT["fields"] {
    switch (type) {
      case "hero":
        return {
          eyebrow: isHome ? clip(b.serviceArea ? `${b.industryLabel} · ${b.serviceArea}` : b.industryLabel, 50) : clip(b.name, 50),
          headline: isHome ? clip(b.tagline ?? b.name, 70)! : clip(pageTitle, 70)!,
          subheadline: clip(isHome ? (usps.length ? usps.slice(0, 3).join(" · ") : b.about) : `${pageTitle} — ${b.name}`, 160) ?? "",
          primaryCta: cta,
          secondaryCta: isHome && slugs.has("services") ? { label: "Our services", url: "/services" } : undefined,
          image: variant === "centered-text" ? undefined : photos.pick(["location", "team"], preset.imageQueries.hero, b.name),
          overlayOpacity: variant === "full-bg-image" ? 45 : undefined,
        };
      case "trust_bar":
        return {
          items: (usps.length >= 3 ? usps : [N("reason 1"), N("reason 2"), N("reason 3")]).slice(0, 6).map((u, i) => ({ icon: icons[i % icons.length], label: clip(u, 40)! })),
        };
      case "features_grid":
        return {
          title: `Why choose ${b.name}`.slice(0, 70),
          items: (usps.length >= 3 ? usps : [N("reason 1"), N("reason 2"), N("reason 3")]).slice(0, 6).map((u, i) => ({ icon: icons[i % icons.length]!, title: clip(u, 40)!, text: "" })),
        };
      case "services_list":
        if (variant === "list-with-price" && b.industry === "law") {
          const results = Array.isArray(input.industry["law.results"]) ? (input.industry["law.results"] as { description?: string; amount?: string }[]) : [];
          return {
            title: "Case results",
            items: (results.length >= 2 ? results : [{ description: N("case result 1") }, { description: N("case result 2") }]).map((r) => ({ title: clip(r.description, 60) ?? "Result", text: "", price: clip(r.amount, 30) })),
          };
        }
        return {
          title: b.industry === "law" ? "Practice areas" : b.industry === "restaurant" ? "What we offer" : b.industry === "spa" ? "Treatments" : "Our services",
          items: services.length >= 2 ? services : [...services, { title: "More services", text: N("another service"), image: { query: `${b.industryLabel} service`, alt: "Service" } }],
        };
      case "about_split":
        return {
          eyebrow: pageTitle === "Home" ? "About us" : undefined,
          title: ["Privacy Policy", "Terms"].includes(pageTitle) ? pageTitle : `About ${b.name}`.slice(0, 70),
          text: ["Privacy Policy", "Terms"].includes(pageTitle) ? N(`${pageTitle} text`) : (clip(b.about, 900) ?? N("about the business")),
          image: photos.pick(["location", "team", "other"], preset.imageQueries.about, b.name),
          bullets: usps.slice(0, 4).map((u) => clip(u, 80)!),
          cta: isHome && slugs.has("about") ? { label: "Learn more", url: "/about" } : undefined,
        };
      case "stats": {
        const items = [
          b.founded ? { value: String(b.founded), label: "Established" } : null,
          input.team.length ? { value: String(input.team.length), label: b.industry === "law" ? "Attorneys" : b.industry === "spa" ? "Therapists" : "Team members" } : null,
          input.services.length ? { value: String(input.services.length), label: b.industry === "law" ? "Practice areas" : b.industry === "spa" ? "Treatments" : "Services" } : null,
        ].filter(Boolean) as { value: string; label: string }[];
        while (items.length < 2) items.push({ value: "—", label: N("a key number") });
        return { items: items.slice(0, 4) };
      }
      case "testimonials":
        return { title: "What our clients say", items: testimonials.length ? testimonials : [{ quote: N("a real client review"), name: "—" }] };
      case "team":
        return { title: b.industry === "law" ? "Our attorneys" : b.industry === "spa" ? "Meet our therapists" : "Meet the team", items: undefined, members: team.length ? team : [{ name: N("team member"), role: "" }] } as Section<"team">["fields"];
      case "gallery": {
        const imgs = Array.from({ length: 6 }, (_, i) => photos.pick(["product", "location", "other"], preset.imageQueries.gallery, `${b.name} photo ${i + 1}`));
        return { title: "Gallery", images: imgs };
      }
      case "menu_pricing": {
        const items = Array.isArray(input.industry["restaurant.menuItems"]) ? (input.industry["restaurant.menuItems"] as Record<string, string>[]) : [];
        const byCat = new Map<string, Record<string, string>[]>();
        for (const it of items) if (it.name) byCat.set(it.category || "Menu", [...(byCat.get(it.category || "Menu") ?? []), it]);
        const categories = [...byCat].slice(0, 8).map(([name, list]) => ({
          name: clip(name, 40)!,
          items: list.slice(0, 20).map((it) => ({
            name: clip(it.name, 60)!,
            description: clip(it.description, 160),
            price: clip(it.price, 20),
            tags: it.tags ? it.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 4).map((t) => t.slice(0, 20)) : undefined,
          })),
        }));
        return { title: "Our menu", categories: categories.length ? categories : [{ name: "Menu", items: [{ name: N("menu items"), price: "" }] }] };
      }
      case "faq":
        return { title: "Frequently asked questions", items: faqs.length >= 2 ? faqs : [...faqs, { question: N("a common question").slice(0, 140), answer: N("its answer") }, { question: N("another question").slice(0, 140), answer: N("its answer") }].slice(0, Math.max(2, faqs.length)) };
      case "cta_banner":
        return {
          title: closingLine(b),
          text: b.phone ? `Call ${b.phone} or reach us online.` : undefined,
          cta,
          image: variant === "image-bg" ? photos.pick(["product", "location"], preset.imageQueries.hero, b.name) : undefined,
        };
      case "contact":
        return {
          title: "Get in touch",
          intro: b.serviceArea ? `Serving ${b.serviceArea}.` : undefined,
          address: clip(b.address, 200),
          phone: clip(b.phone, 30),
          email: clip(b.email, 120),
          hours: b.hours.slice(0, 7),
          showMap: Boolean(b.address),
          showForm: true,
          bookingUrl: input.goals.bookingUrl,
        };
      case "composed":
        // Designed sections only come from the AI engine; the starter never plans one.
        return { name: pageTitle, role: "other", container: "contained", pad: "lg", nodes: [{ id: "n1", parent: null, type: "heading", text: pageTitle, size: "h2" }] };
    }
  }

  const pages = input.pages.map((pg) => {
    const plan = preset.plans[pg.slug] ?? preset.plans["*"]!;
    const sections = plan.map((p) => ({
      id: id(p.type),
      type: p.type,
      variant: p.variant,
      background: p.background,
      fields: fields(p.type, p.variant, pg.title, pg.slug === "home"),
    })) as PageSectionT[];
    return {
      slug: pg.slug,
      title: pg.title,
      seo: {
        title: clip(pg.slug === "home" ? `${b.name} — ${b.tagline ?? b.industryLabel}` : `${pg.title} | ${b.name}`, 70)!,
        description: clip(b.about ?? `${b.name}, ${b.industryLabel}${b.serviceArea ? ` in ${b.serviceArea}` : ""}.`, 170)!,
      },
      sections,
    };
  });

  const socialPlatform = (p: string) =>
    (({ facebook: "facebook", instagram: "instagram", linkedin: "linkedin", x: "x", youtube: "youtube", tiktok: "tiktok", google_business: "google" }) as const)[p] ?? null;
  const lawDisclaimer =
    b.industry === "law"
      ? (typeof input.industry["law.disclaimer"] === "string" && (input.industry["law.disclaimer"] as string)) ||
        "The information on this website is for general information purposes only. Nothing on this site should be taken as legal advice for any individual case or situation. Viewing this site does not create an attorney-client relationship."
      : undefined;

  const spec: DesignSpec = {
    specVersion: "1.0",
    site: { name: b.name, industry: b.industry, language: "en", logoAssetId: input.brand.logoAssetId, seo: { titleTemplate: `%s | ${b.name}`.slice(0, 80) } },
    tokens: tokensFor(input, preset),
    global: {
      header: {
        id: "sec_header",
        type: "header",
        variant: "logo-left-cta",
        background: "background",
        fields: { logoText: clip(b.name, 40)!, cta, phone: clip(b.phone, 30), showPhone: Boolean(b.phone) && input.goals.main === "phone_calls" },
      },
      footer: {
        id: "sec_footer",
        type: "footer",
        variant: "columns",
        background: "dark",
        fields: {
          about: clip(b.tagline ?? b.about, 200),
          // No closing band by default: every page already ends with its own call to action.
          address: clip(b.address, 200),
          phone: clip(b.phone, 30),
          email: clip(b.email, 120),
          hours: b.hours.slice(0, 7).map((h) => ({ days: h.days.slice(0, 40), time: h.time.slice(0, 40) })),
          columns: [{ title: "Explore", links: input.pages.slice(0, 8).map((p) => ({ label: p.title.slice(0, 40), url: p.slug === "home" ? "/" : `/${p.slug}` })) }],
          social: input.social
            .map((s) => ({ platform: socialPlatform(s.platform), url: s.url }))
            .filter((s): s is { platform: NonNullable<ReturnType<typeof socialPlatform>>; url: string } => Boolean(s.platform))
            .slice(0, 7),
          disclaimer: clip(lawDisclaimer, 600),
        },
      },
    },
    pages,
  };

  // Drop "items: undefined" etc. and run through the validator (fixes contrast).
  const clean = JSON.parse(JSON.stringify(spec));
  const res = validateSpec(clean);
  if (!res.ok || !res.spec) throw new Error(`Starter design invalid: ${res.issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`);
  return res.spec;
}
