/**
 * Content coverage: the client's lists (services, team, menu, packages) must appear in full on the
 * page that exists for them. The page plan is written by the model, which sometimes moves a list
 * to Home and leaves its own page without it (a "Treatments" page with no treatments). We tell the
 * planner what each page must hold, then check the result and repair it without AI.
 */
import type { DesignSpec } from "@acfb/design-spec";
import type { DesignInput } from "../input";

export type Holds = "services" | "team" | "menu" | "packages" | "areas";

/** Which list a page slug exists for (industry page slugs from packages/industries). */
const HOLDS: Record<string, Holds> = {
  services: "services",
  treatments: "services",
  "practice-areas": "services",
  team: "team",
  attorneys: "team",
  menu: "menu",
  packages: "packages",
  "service-areas": "areas",
  programs: "services",
  causes: "services",
};

export function pageHolds(slug: string): Holds | undefined {
  return HOLDS[slug];
}

type Item = { name: string; detail?: string };

/** The client's items for a list, with the detail that must show next to each (price, role…). */
export function itemsFor(input: DesignInput, holds: Holds): Item[] {
  const rows = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  switch (holds) {
    case "services":
      return input.services.map((x) => ({ name: x.name, detail: x.price }));
    case "team":
      return input.team.map((x) => ({ name: x.name, detail: x.role }));
    case "menu":
      return rows(input.industry["restaurant.menuItems"]).map((r) => ({ name: s(r.name) ?? "", detail: s(r.price) })).filter((x) => x.name);
    case "packages":
      return rows(input.industry["spa.packages"]).map((r) => ({ name: s(r.name) ?? "", detail: s(r.price) })).filter((x) => x.name);
    case "areas": {
      const list = input.industry["trades.serviceAreas"];
      return (Array.isArray(list) ? list : []).map((a) => s(a)).filter((a): a is string => Boolean(a)).map((name) => ({ name }));
    }
  }
}

const LABEL: Record<Holds, string> = { services: "services", team: "team members", menu: "menu items", packages: "packages", areas: "service areas (towns)" };

/** Planner instructions: what each page MUST show (only for lists the client filled in). */
export function contentRequirements(input: DesignInput, slugs: string[]): string {
  const lines: string[] = [];
  for (const slug of slugs) {
    const h = pageHolds(slug);
    if (!h) continue;
    const items = itemsFor(input, h);
    if (!items.length) continue;
    lines.push(
      `- /${slug} MUST list ALL ${items.length} ${LABEL[h]}${h === "services" || h === "packages" || h === "menu" ? " with their prices" : ""}, by name: ${items
        .map((i) => `${i.name}${i.detail ? ` (${i.detail})` : ""}`)
        .join("; ")}. Plan a section whose content note names every one. Home may show a selection; this page shows them all.`,
    );
  }
  return lines.length ? lines.join("\n") : "- none";
}

/** Packages as price-list rows (services_list items) for the non-AI repair. */
export function packageRows(input: DesignInput): { title: string; text: string; price?: string }[] {
  const rows = Array.isArray(input.industry["spa.packages"]) ? (input.industry["spa.packages"] as Record<string, unknown>[]) : [];
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  return rows
    .filter((r) => s(r.name))
    .map((r) => ({
      title: s(r.name)!.slice(0, 60),
      text: [s(r.includes), s(r.duration)].filter(Boolean).join(" · ").slice(0, 200),
      price: s(r.price)?.slice(0, 30),
    }));
}

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").replace(/[’‘]/g, "'");

/** Items whose name is not anywhere on the page. */
export function missingItems(page: DesignSpec["pages"][number], items: Item[]): Item[] {
  const text = norm(JSON.stringify(page.sections));
  return items.filter((i) => !text.includes(norm(i.name)));
}
