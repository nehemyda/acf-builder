/**
 * Visual critique for composed sections (knowledge/11-critique-rubric.md, docs/08 §5):
 *  - critiqueSection: rubric scores + ≤3 concrete issues, from desktop+mobile renders,
 *    the node JSON and the automatic checks (the outside signal self-correction needs).
 *  - judgePair: pairwise A/B; callers run it in both orders and accept only a double win.
 */
import { z } from "zod";
import type { ComposedFields, DesignSpec } from "@acfb/design-spec";
import type { Session } from "../gemini";
import type { DesignInput } from "../input";
import { describeCards } from "./direction";
import { knowledge } from "./knowledge";
import { toWire } from "./normalize";

export const DIMENSIONS = ["hierarchy", "typography", "color", "spacing", "imagery", "distinctiveness"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

const CritiqueWire = z.object({
  scores: z.object({
    hierarchy: z.number(),
    typography: z.number(),
    color: z.number(),
    spacing: z.number(),
    imagery: z.number(),
    distinctiveness: z.number(),
  }),
  reasons: z.string().describe("One short line per dimension"),
  issues: z.array(
    z.object({
      severity: z.enum(["blocker", "major", "minor"]),
      node: z.string(),
      problem: z.string(),
      fix: z.string(),
    }),
  ),
});
export type Critique = z.infer<typeof CritiqueWire>;

export interface SectionShots {
  desktop: Uint8Array;
  mobile: Uint8Array;
}

export interface CheckResult {
  name: string;
  ok: boolean;
  detail?: string;
}

function directionLine(spec: DesignSpec) {
  return spec.direction
    ? `${describeCards(spec.direction.cards)}\nConcept: ${spec.direction.concept}. Signature move: ${spec.direction.signature}`
    : "(no recorded direction)";
}

/**
 * The client's facts from the CC form, for the critic: everything here is TRUE and must not be
 * flagged as "invented" (the ban list is about facts the AI made up, not the client's own).
 */
export function factSheet(input: DesignInput): string {
  const b = input.business;
  const lines = [
    `Business: ${b.name} (${b.industryLabel})`,
    b.founded ? `Founded: ${b.founded}` : "",
    b.address ? `Address: ${b.address.replace(/\n+/g, ", ")}` : "",
    b.phone ? `Phone: ${b.phone}` : "",
    b.hours ? `Hours: ${b.hours}` : "",
    b.tagline ? `Tagline: ${b.tagline}` : "",
    input.goals.usps.length ? `Selling points: ${input.goals.usps.join("; ")}` : "",
    input.services.length ? `Services: ${input.services.map((x) => `${x.name}${x.price ? ` (${x.price})` : ""}`).join("; ")}` : "",
    input.team.length ? `Team: ${input.team.map((t) => `${t.name}${t.role ? `, ${t.role}` : ""}${t.credentials ? ` (${t.credentials})` : ""}`).join("; ")}` : "",
    input.testimonials.length ? `Reviews: ${input.testimonials.map((t) => `${t.name ?? "?"} on ${t.source ?? "?"}${t.rating ? ` ${t.rating}★` : ""}`).join("; ")}` : "",
    ...Object.entries(input.industry)
      .filter(([, v]) => typeof v === "string" || typeof v === "number" || (Array.isArray(v) && v.every((x) => typeof x === "string")))
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`),
  ];
  return lines.filter(Boolean).join("\n").slice(0, 2500);
}

export async function critiqueSection(
  ai: Session,
  spec: DesignSpec,
  s: { id: string; background: string; fields: ComposedFields },
  shots: SectionShots,
  checks: CheckResult[],
  fixed: string[],
  facts?: string,
): Promise<Critique> {
  const failed = checks.filter((c) => !c.ok);
  const out = await ai.object(CritiqueWire, knowledge("critic"), {
    text: `## Design direction
${directionLine(spec)}
Fonts: ${spec.tokens.fonts.heading} / ${spec.tokens.fonts.body}. Mask: ${spec.tokens.mask ?? "default"}.

## Section "${s.fields.name}" (role ${s.fields.role}, background ${s.background})
Nodes: ${JSON.stringify(toWire(s.fields))}

## Automatic checks
${checks.length ? checks.map((c) => `- ${c.ok ? "PASS" : "FAIL"} ${c.name}${c.detail ? `: ${c.detail}` : ""}`).join("\n") : "- none"}
${failed.length ? "Failed checks MUST be the first issues." : ""}

${facts ? `## Client facts (from the client's form — all TRUE; never flag these as invented)\n${facts}\n\n` : ""}## Already fixed (don't repeat these)
${fixed.length ? fixed.map((f) => `- ${f}`).join("\n") : "- nothing yet"}

Two images follow: DESKTOP (1440px layout, scaled down), then MOBILE (390px wide). "Photo: …" boxes are placeholders and "[[NEEDS CONTENT …]]" marks missing facts — ignore both.
Based on the above, score the six dimensions (1–10) and list at most 3 issues, each with the node id and one concrete fix expressed as node/field changes.`,
    images: [shots.desktop, shots.mobile],
  });
  out.issues = out.issues.slice(0, 3);
  return out;
}

export function passes(c: Critique, checks: CheckResult[]): boolean {
  return checks.every((x) => x.ok) && DIMENSIONS.every((d) => (c.scores[d] ?? 0) >= 8);
}

export function weakest(c: Critique, n = 2): Dimension[] {
  return [...DIMENSIONS].sort((a, b) => (c.scores[a] ?? 0) - (c.scores[b] ?? 0)).slice(0, n);
}

const JudgeWire = z.object({ winner: z.enum(["A", "B", "tie"]), reason: z.string() });

/** One pairwise comparison. Run twice with A/B swapped; accept a change only if it wins both. */
export async function judgePair(ai: Session, a: SectionShots, b: SectionShots, context: string): Promise<"A" | "B" | "tie"> {
  const out = await ai.object(JudgeWire, knowledge("critic"), {
    text: `Pairwise judging (see "Pairwise judging" in the rubric). Section: ${context}
Four images follow: A desktop, A mobile, B desktop, B mobile. Ignore "Photo: …" placeholders.
Which version is better on the six dimensions and the automatic checks? Answer "tie" if the difference is small or unclear.`,
    images: [a.desktop, a.mobile, b.desktop, b.mobile],
  });
  return out.winner;
}
