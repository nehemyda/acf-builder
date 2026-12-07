import type { DesignSpeed } from "@acfb/db/settings";

/**
 * How long each pipeline stage usually takes, learned from this agency's own audit log
 * (project.status_changed rows), with defaults until there are enough runs to go on.
 */
export interface StageTimes {
  /** Seconds from "design_generating" to the design being ready for review, per design speed. */
  design: Record<DesignSpeed, number>;
  /** Seconds per build stage (design_approved, provisioning, building, qa, launching). */
  build: Record<string, number>;
  /** Runs each design estimate is based on (0 = default). */
  designSamples: Record<DesignSpeed, number>;
}

/** Defaults (seconds), from timed test runs: generation ~4 min, review 0 / ~2.5 / ~5 min. */
export const DEFAULT_TIMES: StageTimes = {
  design: { fast: 300, standard: 450, best: 600 },
  build: { design_approved: 15, provisioning: 30, building: 60, qa: 90, launching: 60 },
  designSamples: { fast: 0, standard: 0, best: 0 },
};

/** Seconds of WordPress work after the design is approved (set up → build → QA). */
export function buildTotal(t: StageTimes): number {
  return t.build.design_approved! + t.build.provisioning! + t.build.building! + t.build.qa!;
}

/** "about 6 min" (rounded up to whole minutes, at least 1). */
export function minutes(seconds: number): string {
  return `${Math.max(1, Math.ceil(seconds / 60))} min`;
}

export const SPEED_INFO: Record<DesignSpeed, { label: string; detail: string }> = {
  fast: { label: "Fast", detail: "Generate only, no AI visual review." },
  standard: { label: "Standard", detail: "One AI review round: critique, fix, keep the better version." },
  best: { label: "Best", detail: "Up to two AI review rounds for the most polished result." },
};
