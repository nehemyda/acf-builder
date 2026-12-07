import type { ProjectStatus } from "@acfb/shared";

/** What the agency has to do next, by status. */
export const NEEDS_YOU: Partial<Record<ProjectStatus, string>> = {
  submitted: "Review the CC form",
  in_review: "Finish the CC form review",
  design_internal_review: "Check the design, then send it to the client",
  design_failed: "Design failed — retry",
  build_failed: "Build failed — retry",
  qa_failed: "QA found problems — fix or override",
  ready_for_launch: "Ready — launch the site",
};
/** Waiting on the client, by status. */
export const WAITING_CLIENT: Partial<Record<ProjectStatus, string>> = {
  draft: "Filling in the CC form",
  changes_requested: "Fixing the CC form",
  design_client_review: "Reviewing the design",
};
export const WORKING: ProjectStatus[] = ["approved", "design_generating", "design_revision", "design_approved", "provisioning", "building", "qa", "launching"];
export const DONE: ProjectStatus[] = ["live", "cancelled", "rejected"];

/** The next step from the agency's side, with who it's waiting on. */
export function staffNext(s: ProjectStatus): { text: string; who: "agency" | "client" | "system" | "done" } {
  if (NEEDS_YOU[s]) return { text: NEEDS_YOU[s]!, who: "agency" };
  if (WAITING_CLIENT[s]) return { text: `Waiting on client: ${WAITING_CLIENT[s]!}`, who: "client" };
  if (WORKING.includes(s)) return { text: "Being worked on automatically", who: "system" };
  return { text: s === "live" ? "Live" : "Closed", who: "done" };
}
