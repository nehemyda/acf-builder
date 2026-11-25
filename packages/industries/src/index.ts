import { STEP_BASICS, STEP_BRAND, STEP_EXTRAS, STEP_GOALS, STEP_PAGES, INDUSTRY_OPTIONS } from "./base";
import { INDUSTRIES } from "./profiles";
import type { AnswerValue, Answers, FieldDef, FormTemplate, IndustryProfile, StepDef } from "./types";

export * from "./types";
export { INDUSTRIES, INDUSTRY_OPTIONS };

export function getIndustry(key: string | null | undefined): IndustryProfile | undefined {
  return key ? INDUSTRIES[key] : undefined;
}

/**
 * Builds the full 7-step CC form for an industry.
 * Without an industry yet, steps 5 and 6 are placeholders.
 */
export function buildFormTemplate(industryKey: string | null | undefined): FormTemplate {
  const ind = getIndustry(industryKey);
  const content: StepDef = {
    id: "content",
    title: "Page content",
    description: "The real content for your pages. Use \"Write it for me\" where you'd like AI help.",
    weight: 30,
    fields: ind?.pageContent ?? [],
  };
  const industry: StepDef = {
    id: "industry",
    title: ind ? `${ind.label} details` : "Industry details",
    description: ind ? undefined : "Choose your industry in step 1 first.",
    weight: 15,
    fields: ind?.questions ?? [],
  };
  return {
    key: ind?.key ?? "base",
    version: ind ? `${ind.key}@${ind.version}` : "base@1",
    steps: [STEP_BASICS, STEP_BRAND, STEP_GOALS, STEP_PAGES, content, industry, STEP_EXTRAS],
  };
}

/** Default selected pages for an industry. */
export function defaultPages(industryKey: string): string[] {
  return getIndustry(industryKey)?.pages.filter((p) => p.recommended).map((p) => p.slug) ?? [];
}

export function isFieldVisible(field: FieldDef, answers: Answers): boolean {
  if (!field.showIf) return true;
  const v = answers[field.showIf.field];
  return v === field.showIf.equals;
}

/** True when an answer counts as filled (AI-write counts as filled). */
export function isFilled(field: FieldDef, v: AnswerValue | undefined): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "object" && !Array.isArray(v) && "aiWrite" in v) {
    return Boolean((v as { aiWrite: boolean }).aiWrite) || String((v as { value: string }).value ?? "").trim() !== "";
  }
  if (typeof v === "string") return v.trim() !== "";
  if (typeof v === "number") return !Number.isNaN(v);
  if (typeof v === "boolean") return true;
  if (Array.isArray(v)) return v.length >= Math.max(1, field.min ?? 1);
  if (typeof v === "object") return Object.keys(v).length > 0;
  return false;
}

export interface CompletenessResult {
  score: number;
  missingRequired: { stepId: string; fieldId: string; label: string }[];
  byStep: Record<string, number>;
}

/**
 * Completeness score (docs/03 §4): weighted per step. Within a step,
 * required fields count double. Steps with weight 0 don't affect the score,
 * but their required fields are still reported as missing.
 */
export function computeCompleteness(template: FormTemplate, answers: Answers): CompletenessResult {
  const missingRequired: CompletenessResult["missingRequired"] = [];
  const byStep: Record<string, number> = {};
  let weighted = 0;
  let totalWeight = 0;

  for (const step of template.steps) {
    let have = 0;
    let total = 0;
    for (const f of step.fields) {
      if (!isFieldVisible(f, answers)) continue;
      const w = f.required ? 2 : 1;
      total += w;
      if (isFilled(f, answers[f.id])) have += w;
      else if (f.required) missingRequired.push({ stepId: step.id, fieldId: f.id, label: f.label });
    }
    const ratio = total === 0 ? 0 : have / total;
    // A step with no fields yet (e.g. industry not chosen) is not "done".
    byStep[step.id] = Math.round(ratio * 100);
    if (step.weight > 0 && total > 0) {
      weighted += ratio * step.weight;
      totalWeight += step.weight;
    }
  }

  const score = totalWeight === 0 ? 0 : Math.round((weighted / totalWeight) * 100);
  return { score, missingRequired, byStep };
}

/**
 * Submit rule: every visible required field is filled.
 * The score is a quality signal for the Admin, not a gate — optional fields
 * would otherwise block clients who answered everything required.
 */
export function canSubmit(result: CompletenessResult): boolean {
  return result.missingRequired.length === 0;
}
export * from "./diff";
