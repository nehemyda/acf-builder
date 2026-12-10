/**
 * CC form answers → a clean, typed brief for design generation.
 * Fields the client marked "Write it for me" are listed in `aiWrite`.
 */
import { getIndustry, type Answers } from "@acfb/industries";

export interface Photo {
  assetId: string;
  name: string;
  tag?: string;
}

export interface DesignInput {
  business: {
    name: string;
    industry: string;
    industryLabel: string;
    tagline?: string;
    about?: string;
    founded?: number;
    phone?: string;
    email?: string;
    address?: string;
    hours: { days: string; time: string }[];
    serviceArea?: string;
  };
  brand: { logoAssetId?: string; colors: string[]; style: string[]; likes: { url: string; note?: string }[]; dislikes: { url: string; note?: string }[] };
  goals: { main?: string; bookingUrl?: string; audience?: string; usps: string[] };
  pages: { slug: string; title: string }[];
  services: { name: string; description?: string; price?: string }[];
  team: { name: string; role?: string; bio?: string; credentials?: string }[];
  testimonials: { quote: string; name?: string; source?: string; rating?: number }[];
  faqs: { question: string; answer?: string }[];
  suggestFaqs: boolean;
  /** Industry-specific answers (dental.*, restaurant.*, law.*, spa.*), raw. */
  industry: Record<string, unknown>;
  social: { platform: string; url: string }[];
  photos: Photo[];
  /** "Keep my current website design": rebuild this site's look with new content (no design review). */
  clone?: { url: string };
  /** Answer keys the client asked AI to write. */
  aiWrite: string[];
}

function str(v: unknown): string | undefined {
  if (typeof v === "string") return v.trim() || undefined;
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object" && "value" in v) return str((v as { value: unknown }).value);
  return undefined;
}
function isAi(v: unknown) {
  return Boolean(v && typeof v === "object" && "aiWrite" in v && (v as { aiWrite: unknown }).aiWrite);
}
function rows(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? (v.filter((r) => r && typeof r === "object") as Record<string, unknown>[]) : [];
}

const DAY_LABEL: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

/** Groups consecutive days with the same hours: "Mon – Fri  9:00 – 17:00". */
function formatHours(h: unknown): { days: string; time: string }[] {
  if (!h || typeof h !== "object") return [];
  const map = h as Record<string, { open?: string; close?: string; closed?: boolean }>;
  const order = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const items = order
    .filter((d) => map[d])
    .map((d) => ({ d, t: map[d]!.closed ? "Closed" : `${map[d]!.open ?? "?"} – ${map[d]!.close ?? "?"}` }));
  const out: { days: string; time: string }[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    const prevDay = last && order[order.indexOf(it.d) - 1];
    if (last && last.time === it.t && last.days.endsWith(DAY_LABEL[prevDay!]!)) {
      last.days = last.days.split(" – ")[0] + " – " + DAY_LABEL[it.d];
    } else out.push({ days: DAY_LABEL[it.d]!, time: it.t });
  }
  return out;
}

export function buildDesignInput(a: Answers): DesignInput {
  const industryKey = str(a["business.industry"]) ?? "dental";
  const ind = getIndustry(industryKey);
  const aiWrite = Object.entries(a)
    .filter(([, v]) => isAi(v))
    .map(([k]) => k);

  const selected = Array.isArray(a["pages.selected"]) ? (a["pages.selected"] as string[]) : [];
  const pageSlugs = ["home", ...selected.filter((s) => s !== "home")].slice(0, 8);
  const pages = pageSlugs.map((slug) => ({ slug, title: ind?.pages.find((p) => p.slug === slug)?.label ?? slug }));

  const photos = (Array.isArray(a["brand.photos"]) ? (a["brand.photos"] as unknown as Photo[]) : []).filter((p) => p?.assetId);
  const logo = a["brand.logo"] as { assetId?: string } | null | undefined;

  const services = rows(a["content.services"]).map((r) => ({ name: str(r.name) ?? "", description: str(r.description), price: str(r.price) }));
  // Industry-specific services also count (dental multiselect, law practice areas).
  if (industryKey === "law") {
    for (const r of rows(a["law.practiceAreas"])) services.push({ name: str(r.name) ?? "", description: str(r.description), price: undefined });
  }
  if (industryKey === "dental" && Array.isArray(a["dental.services"])) {
    const labels = new Map(ind?.questions.find((q) => q.id === "dental.services")?.options?.map((o) => [o.value, o.label]) ?? []);
    const have = new Set(services.map((s) => s.name.toLowerCase()));
    for (const v of a["dental.services"] as string[]) {
      const label = labels.get(v) ?? v;
      // "Implants" is already covered by a detailed "Dental Implants" entry.
      if (![...have].some((h) => h.includes(label.toLowerCase()))) services.push({ name: label, description: undefined, price: undefined });
    }
  }
  if (industryKey === "spa" && Array.isArray(a["spa.categories"])) {
    // Treatment types count as services when the detailed list doesn't already cover them.
    const labels = new Map(ind?.questions.find((q) => q.id === "spa.categories")?.options?.map((o) => [o.value, o.label]) ?? []);
    const have = services.map((s) => `${s.name} ${s.description ?? ""}`.toLowerCase());
    for (const v of a["spa.categories"] as string[]) {
      const label = labels.get(v) ?? v;
      const stem = label.toLowerCase().replace(/s$/, "").split(" ")[0]!;
      if (!have.some((h) => h.includes(stem))) services.push({ name: label, description: undefined, price: undefined });
    }
  }
  const team = rows(a["content.team"]).map((r) => ({ name: str(r.name) ?? "", role: str(r.role), bio: str(r.bio), credentials: str(r.credentials) }));
  if (industryKey === "law") {
    for (const r of rows(a["law.attorneys"])) {
      team.push({ name: str(r.name) ?? "", role: str(r.title) ?? "Attorney", bio: str(r.bio), credentials: [str(r.bar), str(r.education)].filter(Boolean).join(" · ") || undefined });
    }
  }

  const industry: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a)) if (k.startsWith(`${industryKey}.`)) industry[k] = v;

  return {
    business: {
      name: str(a["business.name"]) ?? "Our business",
      industry: industryKey,
      industryLabel: ind?.label ?? industryKey,
      tagline: str(a["business.tagline"]),
      about: str(a["business.about"]),
      founded: typeof a["business.founded"] === "number" ? (a["business.founded"] as number) : undefined,
      phone: str(a["business.phone"]),
      email: str(a["business.email"]),
      address: str(a["business.address"]),
      hours: formatHours(a["business.hours"]),
      serviceArea: str(a["business.serviceArea"]),
    },
    brand: {
      logoAssetId: logo?.assetId,
      colors: Array.isArray(a["brand.colors"]) ? (a["brand.colors"] as string[]).filter((c) => /^#[0-9a-f]{6}$/i.test(c)) : [],
      style: Array.isArray(a["brand.style"]) ? (a["brand.style"] as string[]) : [],
      likes: rows(a["brand.likes"]).map((r) => ({ url: str(r.url) ?? "", note: str(r.note) })).filter((r) => r.url),
      dislikes: rows(a["brand.dislikes"]).map((r) => ({ url: str(r.url) ?? "", note: str(r.note) })).filter((r) => r.url),
    },
    goals: {
      main: str(a["goals.main"]),
      bookingUrl: str(a["goals.bookingUrl"]) ?? str(a["restaurant.reservationsUrl"]),
      audience: str(a["goals.audience"]),
      usps: Array.isArray(a["goals.usps"]) ? (a["goals.usps"] as string[]).filter(Boolean) : [],
    },
    pages,
    services: services.filter((s) => s.name),
    team: team.filter((t) => t.name),
    testimonials: rows(a["content.testimonials"])
      .map((r) => ({ quote: str(r.quote) ?? "", name: str(r.name), source: str(r.source), rating: typeof r.rating === "number" ? r.rating : undefined }))
      .filter((t) => t.quote),
    faqs: rows(a["content.faqs"]).map((r) => ({ question: str(r.question) ?? "", answer: str(r.answer) })).filter((f) => f.question),
    suggestFaqs: a["content.suggestFaqs"] === true,
    industry,
    social: rows(a["extras.social"]).map((r) => ({ platform: str(r.platform) ?? "", url: str(r.url) ?? "" })).filter((s) => s.url),
    photos,
    aiWrite,
    clone: a["site.mode"] === "clone" && typeof a["site.cloneUrl"] === "string" && a["site.cloneUrl"].trim() ? { url: a["site.cloneUrl"].trim() } : undefined,
  };
}
