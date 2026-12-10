import type { ProjectStatus } from "@acfb/shared";

/** What the build/QA/launch progress tracker shows: when the current stage started and its current step. */
export interface BuildProgressInfo {
  /** When the project entered its current status (ISO). */
  since: string | null;
  /** The step the worker is on right now (site step or QA step), if any. */
  step: string | null;
  /** Site setup steps done so far (db, container, wp_install, plugins, theme, content). */
  doneSteps: string[];
  /** Usual seconds per stage for this agency (learned from past runs). */
  expect?: Record<string, number>;
}

/** Statuses after design approval, where the tracker is shown. */
export const PROGRESS_STATES: ProjectStatus[] = ["design_approved", "provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "launching", "live"];
