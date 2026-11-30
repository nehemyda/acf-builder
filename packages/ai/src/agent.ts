/**
 * AI edit agent (Phase 4). Plain-language request → a small plan of typed
 * operations on the Design Spec → executed one at a time → validated spec.
 *
 * Guardrails (docs/02 §7): the agent only edits the Design Spec (content, layout
 * variants, backgrounds, colors/fonts, sections). It cannot add or delete pages,
 * run code, install plugins or touch users. Max 8 operations per request.
 * Nothing reaches the site without a snapshot, and nothing stays without approval.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  BACKGROUNDS,
  PAGE_SECTION_TYPES,
  SECTION_FIELDS,
  SECTION_LABELS,
  SECTION_VARIANTS,
  Tokens,
  validateSpec,
  type DesignSpec,
  type PageSectionT,
  type SpecIssue,
} from "@acfb/design-spec";
import { reviseTokens, Session, SYSTEM, type AiUsageTotals } from "./gemini";
import { reviseComposed } from "./engine/revise";
import type { DesignInput } from "./input";

export const AGENT_OPS = ["edit_section", "add_section", "remove_section", "update_tokens", "update_header", "update_footer", "fill_stock_photos"] as const;
export type AgentOpName = (typeof AGENT_OPS)[number];

export interface AgentOp {
  op: AgentOpName;
  page?: string;
  sectionId?: string;
  sectionType?: string;
  afterSectionId?: string | null;
  instruction: string;
  result?: "done" | "skipped" | "failed";
  note?: string;
}

export interface AgentPlan {
  summary: string;
  operations: AgentOp[];
  refusal: string | null;
}

export interface SpecChange {
  path: string;
  label: string;
  before: unknown;
  after: unknown;
}

function siteOutline(spec: DesignSpec) {
  return spec.pages
    .map(
      (p) =>
        `Page "${p.title}" (slug ${p.slug}):\n` +
        p.sections.map((s) => `  - ${s.id}: ${s.type}/${s.variant}/${s.background} — ${JSON.stringify(s.fields).slice(0, 160)}`).join("\n"),
    )
    .join("\n");
}

/** Step 1: turn the request into operations. */
/** An earlier message in the same chat (so follow-ups like "a bit darker" make sense). */
export interface ChatTurn {
  request: string;
  summary: string | null;
  /** kept, undone, failed or waiting */
  outcome: string;
}

export async function planAgentEdit(
  spec: DesignSpec,
  request: string,
  opts: { history?: ChatTurn[]; stage?: "site" | "design" } = {},
): Promise<{ plan: AgentPlan; usage: AiUsageTotals }> {
  const history = (opts.history ?? []).slice(-6);
  const earlier = history.length
    ? `\nEarlier in this conversation (oldest first) — use it to understand follow-ups like "a bit darker" or "undo that part", but only do what the NEW request asks:\n${history
        .map((h, i) => `${i + 1}. Asked: "${h.request.slice(0, 400)}" → ${h.outcome}${h.summary ? `: ${h.summary.slice(0, 200)}` : ""}`)
        .join("\n")}\n`
    : "";
  const ai = new Session();
  const slugs = spec.pages.map((p) => p.slug);
  const ids = spec.pages.flatMap((p) => p.sections.map((s) => s.id));
  const Plan = z.object({
    summary: z.string().max(300),
    refusal: z.string().max(300).nullable(),
    operations: z
      .array(
        z.object({
          op: z.enum(AGENT_OPS),
          page: z.enum(slugs as [string, ...string[]]).nullable(),
          sectionId: z.enum(ids as [string, ...string[]]).nullable(),
          sectionType: z.enum(PAGE_SECTION_TYPES as [string, ...string[]]).nullable(),
          afterSectionId: z.enum(ids as [string, ...string[]]).nullable(),
          instruction: z.string().max(400),
        }),
      )
      .max(8),
  });
  const out = await ai.object(
    Plan,
    SYSTEM,
    `An agency admin asked for this change to a ${opts.stage === "design" ? "client website design (not built yet)" : "live client website"}:
"""${request}"""
${earlier}
Plan it as a short list of operations (max 8):
- edit_section: change one existing section (needs page + sectionId). Text, items, layout variant or background.
- add_section: insert a new section (needs page + sectionType; afterSectionId = section to insert after, or null for the end).
- remove_section: remove one section (needs page + sectionId). Only if the request clearly asks.
- update_tokens: site-wide colors / fonts / corner radius / spacing / button style.
- update_header / update_footer: the global header or footer.
- fill_stock_photos: replace image placeholders ("Photo: …" boxes) with real stock photos, site-wide. Use when asked for photos/images/pictures.
Each operation's "instruction" says exactly what to do. Prefer the smallest change that satisfies the request.
If the request needs something you cannot do (new pages, deleting pages, plugins, code, users, anything outside the site's design and content), set "refusal" to a short explanation and return no operations.
Never invent facts (prices, credentials, reviews); use "[[NEEDS CONTENT: …]]" for facts that aren't in the site.

Section library: ${PAGE_SECTION_TYPES.map((t) => `${t} (${SECTION_VARIANTS[t].join("/")})`).join(", ")}
Current tokens: ${JSON.stringify(spec.tokens)}
Current site:
${siteOutline(spec)}`,
  );
  const operations: AgentOp[] = out.operations.map((o) => ({
    op: o.op,
    page: o.page ?? undefined,
    sectionId: o.sectionId ?? undefined,
    sectionType: o.sectionType ?? undefined,
    afterSectionId: o.afterSectionId,
    instruction: o.instruction,
  }));
  return { plan: { summary: out.summary, operations, refusal: out.refusal }, usage: ai.usage };
}

/** Step 2: execute operations one by one. Failed operations are reported, never half-applied. */
export async function executeAgentPlan(
  spec: DesignSpec,
  ops: AgentOp[],
  input: DesignInput,
  log?: (tool: string, inputValue: unknown, output: unknown, ok: boolean, ms: number) => Promise<void>,
  /** Fills image placeholders in place (needs network + storage, so the worker provides it). */
  fillPhotos?: (spec: DesignSpec) => Promise<string>,
): Promise<{ spec: DesignSpec; ops: AgentOp[]; issues: SpecIssue[]; usage: AiUsageTotals }> {
  const ai = new Session();
  let next: DesignSpec = JSON.parse(JSON.stringify(spec));
  const photos = JSON.stringify(input.photos.map((p) => ({ assetId: p.assetId, tag: p.tag })));
  const composedCtx = (pageTitle: string) => ({
    pageTitle,
    photos: input.photos.map((p) => `${p.assetId} (${p.tag ?? "other"}: ${p.name})`),
    photoIds: new Set(input.photos.map((p) => p.assetId)),
    links: next.pages.map((p) => (p.slug === "home" ? "/" : `/${p.slug}`)),
  });
  const done: AgentOp[] = [];
  /**
   * Gemini sometimes garbles a bare "/" link it wasn't asked to touch ("界", "SLASH").
   * Where an edited link is no longer a valid link but the old one was, keep the old one.
   */
  const validLink = (u: unknown) => typeof u === "string" && /^(\/[a-z0-9-]*\/?(#.*)?$|https?:\/\/[^/\s]+|tel:\+?[\d\s().-]{7,}$|mailto:[^\s@]+@[^\s@]+$|#)/.test(u);
  const keepGoodLinks = (oldV: unknown, newV: unknown): unknown => {
    if (Array.isArray(oldV) && Array.isArray(newV)) return newV.map((x, i) => keepGoodLinks(oldV[i], x));
    if (oldV && newV && typeof oldV === "object" && typeof newV === "object" && !Array.isArray(newV)) {
      const out: Record<string, unknown> = { ...(newV as Record<string, unknown>) };
      for (const [k, v] of Object.entries(out)) {
        const o = (oldV as Record<string, unknown>)[k];
        if (/^(url|link|bookingUrl)$/.test(k) && !validLink(v) && validLink(o)) out[k] = o;
        else out[k] = keepGoodLinks(o, v);
      }
      return out;
    }
    return newV;
  };
  // Link problems already in the site aren't the agent's fault; only new ones are rejected.
  const linkIssues = (s: DesignSpec) =>
    new Set((validateSpec(JSON.parse(JSON.stringify(s))).issues ?? []).filter((i) => /does not point to a page/.test(i.message)).map((i) => i.message));

  for (const op of ops) {
    const t = Date.now();
    const r: AgentOp = { ...op };
    const before = JSON.stringify(next);
    const baseline = linkIssues(next);
    try {
      const page = op.page ? next.pages.find((p) => p.slug === op.page) : undefined;
      if (op.op === "edit_section") {
        const idx = page?.sections.findIndex((s) => s.id === op.sectionId) ?? -1;
        if (!page || idx < 0) throw new Error("Section not found");
        const s = page.sections[idx]!;
        if (s.type === "composed") {
          const rc = await reviseComposed(ai, next, s.fields, s.background, [op.instruction ?? ""], composedCtx(page.title));
          if (!rc.fields) throw new Error(rc.problems.join("; ").slice(0, 180) || "Could not edit this section");
          page.sections[idx] = { ...s, fields: { ...rc.fields, nodes: rc.fields.nodes.map((n) => {
            const old = s.fields.nodes.find((o) => o.id === n.id);
            return old && old.url && n.url && !validLink(n.url) && validLink(old.url) ? { ...n, url: old.url } : n;
          }) } } as PageSectionT;
        } else {
        const out = await ai.object(
          z.object({ variant: z.enum(SECTION_VARIANTS[s.type]), background: z.enum(BACKGROUNDS), fields: SECTION_FIELDS[s.type] }),
          SYSTEM,
          `Edit this "${s.type}" section on the "${page.title}" page. Do exactly this, keep everything else the same:\n${op.instruction}\n\nCurrent: ${JSON.stringify({ variant: s.variant, background: s.background, fields: s.fields })}\nClient photos: ${photos}`,
        );
        page.sections[idx] = { ...s, variant: out.variant, background: out.background, fields: keepGoodLinks(s.fields, out.fields) } as PageSectionT;
        }
      } else if (op.op === "add_section" && op.sectionType === "composed") {
        if (!page) throw new Error("Page not found");
        const seed = { name: "New section", role: "other" as const, container: "contained" as const, pad: "lg" as const, nodes: [{ id: "n1", parent: null, type: "heading" as const, text: "New section", size: "h2" as const }] };
        const neighbours = page.sections.map((x) => `${x.type}/${x.background}`).join(", ");
        const rc = await reviseComposed(ai, next, seed, "background", [`Design a NEW section from scratch: ${op.instruction}. Other sections on the page: ${neighbours} — keep the rhythm. Facts available: ${JSON.stringify({ business: input.business, services: input.services, testimonials: input.testimonials }).slice(0, 2500)}`], composedCtx(page.title));
        if (!rc.fields) throw new Error(rc.problems.join("; ").slice(0, 180) || "Could not design the section");
        const section = { id: `sec_composed_${randomUUID().slice(0, 6)}`, type: "composed", variant: "custom", background: "background", fields: rc.fields } as PageSectionT;
        const after = op.afterSectionId ? page.sections.findIndex((x) => x.id === op.afterSectionId) : -1;
        page.sections.splice(after >= 0 ? after + 1 : page.sections.length, 0, section);
        r.note = `Added ${section.id}`;
      } else if (op.op === "add_section") {
        const type = op.sectionType as PageSectionT["type"] | undefined;
        if (!page || !type || !(PAGE_SECTION_TYPES as string[]).includes(type)) throw new Error("Page or section type missing");
        const out = await ai.object(
          z.object({ variant: z.enum(SECTION_VARIANTS[type]), background: z.enum(BACKGROUNDS), fields: SECTION_FIELDS[type] }),
          SYSTEM,
          `Create a new "${SECTION_LABELS[type]}" section for the "${page.title}" page of ${next.site.name}:\n${op.instruction}\n\nUse only facts from the site and brief; otherwise "[[NEEDS CONTENT: …]]".\nOther sections on the page: ${page.sections.map((s) => `${s.type}/${s.background}`).join(", ")} (pick a background that keeps rhythm).\nBusiness brief: ${JSON.stringify({ business: input.business, goals: input.goals, services: input.services, faqs: input.faqs })}\nClient photos: ${photos}`,
        );
        const section = { id: `sec_${type}_${randomUUID().slice(0, 6)}`, type, variant: out.variant, background: out.background, fields: out.fields } as PageSectionT;
        const after = op.afterSectionId ? page.sections.findIndex((s) => s.id === op.afterSectionId) : -1;
        page.sections.splice(after >= 0 ? after + 1 : page.sections.length, 0, section);
        r.note = `Added ${section.id}`;
      } else if (op.op === "remove_section") {
        if (!page) throw new Error("Page not found");
        if (page.sections.length <= 1) throw new Error("A page must keep at least one section");
        const before = page.sections.length;
        page.sections = page.sections.filter((s) => s.id !== op.sectionId);
        if (page.sections.length === before) throw new Error("Section not found");
      } else if (op.op === "update_tokens") {
        next.tokens = await reviseTokens(ai, next.tokens, [op.instruction ?? ""]);
      } else if (op.op === "fill_stock_photos") {
        if (!fillPhotos) throw new Error("Stock photos are not available here");
        r.note = await fillPhotos(next);
      } else if (op.op === "update_header" || op.op === "update_footer") {
        const key = op.op === "update_header" ? "header" : "footer";
        const g = next.global[key];
        const out = await ai.object(
          z.object({ variant: z.enum(SECTION_VARIANTS[key]), background: z.enum(BACKGROUNDS), fields: SECTION_FIELDS[key] }),
          SYSTEM,
          `Edit the site ${key}: ${op.instruction}\nKeep everything else. Current: ${JSON.stringify({ variant: g.variant, background: g.background, fields: g.fields })}\nSite pages: ${next.pages.map((p) => (p.slug === "home" ? "/" : `/${p.slug}`)).join(", ")}`,
        );
        (next.global as Record<string, unknown>)[key] = { ...g, variant: out.variant, background: out.background, fields: keepGoodLinks(g.fields, out.fields) };
      }
      // Guardrail: undo an operation that introduces a broken link (the model once turned "/" into "界").
      const added = [...linkIssues(next)].filter((m) => !baseline.has(m));
      if (added.length) {
        next = JSON.parse(before);
        throw new Error(`Rejected: it would add a broken link (${added[0]!.replace(/^Link /, "")})`);
      }
      r.result = "done";
      await log?.(op.op, op, { ok: true, note: r.note ?? null }, true, Date.now() - t);
    } catch (e) {
      r.result = "failed";
      r.note = (e as Error).message.slice(0, 200);
      await log?.(op.op, op, { error: r.note }, false, Date.now() - t);
    }
    done.push(r);
  }

  const v = validateSpec(JSON.parse(JSON.stringify(next)));
  if (!v.ok || !v.spec) throw new Error(`The edited design is invalid: ${v.issues.filter((i) => i.level === "error").map((i) => i.message).join("; ")}`);
  return { spec: v.spec, ops: done, issues: v.issues, usage: ai.usage };
}

const ROLE_NAMES: Record<string, string> = {
  hero: "Hero",
  intro: "Intro",
  proof: "Reviews & proof",
  offer: "Services / offer",
  story: "Story",
  people: "Team",
  gallery: "Gallery",
  process: "How it works",
  reassurance: "Reassurance",
  action: "Call to action",
  contact: "Contact",
  other: "Section",
};
const NODE_NAMES: Record<string, string> = { heading: "Heading", text: "Text", button: "Button", image: "Photo", badge: "Badge", quote: "Quote", label: "Label", list: "List" };
const KEY_NAMES: Record<string, string> = { text: "text", href: "link", assetId: "photo", alt: "photo description", variant: "style", background: "background", color: "colour" };

/** "Designed section" → its role ("Hero", "Contact"…); other sections keep their type name. */
function sectionName(s: { type: string; fields: unknown }): string {
  const role = s.type === "composed" ? (s.fields as { role?: string })?.role : undefined;
  return role ? (ROLE_NAMES[role] ?? "Section") : SECTION_LABELS[s.type as keyof typeof SECTION_LABELS];
}

/** One step of a change path in words: array items by their type ("Heading", "Button 2"), keys by name. */
function partLabel(key: string, value: unknown, inArray: boolean): string {
  if (key === "nodes") return "";
  if (inArray) {
    const t = value && typeof value === "object" ? ((value as { type?: string }).type ?? null) : null;
    return t ? (NODE_NAMES[t] ?? t[0]!.toUpperCase() + t.slice(1)) : `item ${Number(key) + 1}`;
  }
  return KEY_NAMES[key] ?? key.replace(/_/g, " ");
}

/** Human-readable field-level diff between two specs. */
export function diffSpecs(a: DesignSpec, b: DesignSpec): SpecChange[] {
  const out: SpecChange[] = [];
  const leaf = (x: unknown) => x === null || typeof x !== "object";
  const walk = (x: unknown, y: unknown, path: string, label: string) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (leaf(x) || leaf(y) || Array.isArray(x) !== Array.isArray(y)) {
      // The same colour written in another case (#2A1C14 vs #2a1c14) isn't a change.
      if (typeof x === "string" && typeof y === "string" && /^#[0-9a-f]{3,8}$/i.test(x) && x.toLowerCase() === y.toLowerCase()) return;
      out.push({ path, label, before: x ?? null, after: y ?? null });
      return;
    }
    if (Array.isArray(x) && Array.isArray(y) && x.length !== y.length) {
      out.push({ path, label: `${label} (${x.length} → ${y.length} items)`, before: x, after: y });
      return;
    }
    const keys = new Set([...Object.keys(x as object), ...Object.keys(y as object)]);
    for (const k of keys) {
      const xv = (x as Record<string, unknown>)[k];
      const yv = (y as Record<string, unknown>)[k];
      const part = partLabel(k, xv ?? yv, Array.isArray(x));
      walk(xv, yv, `${path}.${k}`, part ? `${label} › ${part}` : label);
    }
  };
  walk(a.tokens, b.tokens, "tokens", "Theme");
  walk(a.global.header, b.global.header, "global.header", "Header");
  walk(a.global.footer, b.global.footer, "global.footer", "Footer");
  for (const pb of b.pages) {
    const pa = a.pages.find((p) => p.slug === pb.slug);
    if (!pa) continue;
    for (const sb of pb.sections) {
      const sa = pa.sections.find((s) => s.id === sb.id);
      const name = `${pb.title} › ${sectionName(sb)}`;
      if (!sa) out.push({ path: `pages.${pb.slug}.${sb.id}`, label: `${name} (new section)`, before: null, after: sb.fields });
      else walk({ variant: sa.variant, background: sa.background, ...sa.fields }, { variant: sb.variant, background: sb.background, ...sb.fields }, `pages.${pb.slug}.${sb.id}`, name);
    }
    for (const sa of pa.sections) {
      if (!pb.sections.some((s) => s.id === sa.id)) out.push({ path: `pages.${pb.slug}.${sa.id}`, label: `${pb.title} › ${sectionName(sa)} (removed)`, before: sa.fields, after: null });
    }
  }
  return out;
}

/** Pages touched by a set of changes (for before/after screenshots). */
export function changedPages(changes: SpecChange[], spec: DesignSpec): string[] {
  if (changes.some((c) => c.path.startsWith("tokens") || c.path.startsWith("global"))) return spec.pages.map((p) => p.slug).slice(0, 3);
  return [...new Set(changes.map((c) => c.path.split(".")[1]!).filter(Boolean))];
}
