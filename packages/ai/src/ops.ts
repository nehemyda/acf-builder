/**
 * Ops agent prompts (docs/09). Small, one item per call, Flash with low thinking.
 * Callers always have a rule-based fallback: these may throw (Gemini down, over budget).
 */
import { z } from "zod";
import { Session, type AiUsageTotals } from "./gemini";

const COMPONENTS = ["ai-generator", "validator", "section", "qa-check", "wordpress", "infra", "gemini", "content", "unknown"] as const;

export const OpsExplanationSchema = z.object({
  cause: z.string().describe("One plain sentence: what went wrong, for an agency Admin (not a developer)."),
  component: z.enum(COMPONENTS).describe("The part of the platform where the problem is."),
  fix: z.string().describe("What the Admin should do now, then (after ';') what would stop it happening again. Max 2 sentences."),
  retry: z.boolean().describe("Would pressing Retry likely work as-is?"),
  severity: z.enum(["low", "medium", "high"]),
});
export type OpsExplanationAi = z.infer<typeof OpsExplanationSchema>;

const PLATFORM = `You are the operations assistant of ACF Builder, a platform that turns a client's content form into an
AI-designed WordPress site. Pipeline: content form → AI design (Gemini: page plan, then one composed section per
call, validated, with a starter-section fallback) → AI visual review → Admin/client approval → WordPress install
(Docker) → build (ACF fields + content import) → QA (visual diff, axe accessibility, links, contact form,
Lighthouse) → launch.
Components: ai-generator (prompting, section generation), validator (schema / contrast / repairs), section
(a section component renders badly), qa-check (the check itself is wrong or too strict), wordpress (WP-CLI, ACF,
theme), infra (Docker, worker, timeouts), gemini (API errors, overload, quota), content (the client's form content
is missing or odd).
Rules: plain English, short. Never invent facts that are not in the evidence. If unsure, say so and pick "unknown".`;

/** Explains one incident from its evidence pack. */
export async function explainIncident(evidence: Record<string, unknown>): Promise<{ explanation: OpsExplanationAi; usage: AiUsageTotals }> {
  const ai = new Session({ fast: true, thinking: "low" });
  const explanation = await ai.object(
    OpsExplanationSchema,
    PLATFORM,
    `Explain this incident.\n\nEvidence (JSON):\n${JSON.stringify(evidence, null, 1).slice(0, 12_000)}`,
  );
  return { explanation, usage: ai.usage };
}

export const DigestSummarySchema = z.object({
  headline: z.string().describe("One sentence: how the platform did yesterday."),
  points: z.array(z.string()).describe("Up to 4 short observations: what got worse, what repeated, what improved."),
  fixes: z.array(z.string()).describe("Up to 3 most useful things to fix, most valuable first, each naming the component."),
});
export type DigestSummary = z.infer<typeof DigestSummarySchema>;

/** Writes the daily digest text from the numbers (the numbers are always shown as-is too). */
export async function summarizeDigest(stats: Record<string, unknown>): Promise<{ summary: DigestSummary; usage: AiUsageTotals }> {
  const ai = new Session({ fast: true, thinking: "low" });
  const summary = await ai.object(
    DigestSummarySchema,
    PLATFORM,
    `Write the daily operations summary for an agency Admin from these numbers (yesterday vs the 7 days before).\n\n${JSON.stringify(stats, null, 1).slice(0, 12_000)}`,
  );
  return {
    summary: { headline: summary.headline, points: summary.points.slice(0, 4), fixes: summary.fixes.slice(0, 3) },
    usage: ai.usage,
  };
}
