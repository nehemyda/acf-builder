/**
 * Project status map — source of truth: docs/02-workflow.md.
 * Pure TypeScript (no Node imports) so it can run inside Temporal workflows.
 */
import type { Role } from "./roles";

export const PROJECT_STATUSES = [
  "draft",
  "submitted",
  "in_review",
  "changes_requested",
  "rejected",
  "approved",
  "design_generating",
  "design_failed",
  "design_internal_review",
  "design_client_review",
  "design_revision",
  "design_approved",
  "provisioning",
  "building",
  "build_failed",
  "qa",
  "qa_failed",
  "ready_for_launch",
  "launching",
  "live",
  "on_hold",
  "cancelled",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** Statuses that end the project workflow. */
export const TERMINAL_STATUSES: readonly ProjectStatus[] = ["rejected", "cancelled", "live"];

export type ActorType = "user" | "system" | "ai_agent";

export interface TransitionRule {
  from: ProjectStatus;
  to: ProjectStatus;
  /** Roles that may trigger it. Empty = system only. */
  roles: readonly Role[];
  /** Human label for buttons and the audit log. */
  label: string;
  /** Reason text required (e.g. reject). */
  requiresReason?: boolean;
}

const ADMIN: readonly Role[] = ["super_admin", "admin"];
const STAFF: readonly Role[] = ["super_admin", "admin", "designer"];
const CLIENT_OR_ADMIN: readonly Role[] = ["client", "super_admin", "admin"];
const SYSTEM: readonly Role[] = [];

export const TRANSITIONS: readonly TransitionRule[] = [
  // Intake
  { from: "draft", to: "submitted", roles: CLIENT_OR_ADMIN, label: "Submit CC form" },
  { from: "submitted", to: "in_review", roles: STAFF, label: "Start review" },
  { from: "in_review", to: "changes_requested", roles: ADMIN, label: "Request changes", requiresReason: true },
  { from: "changes_requested", to: "submitted", roles: CLIENT_OR_ADMIN, label: "Resubmit CC form" },
  { from: "in_review", to: "rejected", roles: ADMIN, label: "Reject", requiresReason: true },
  { from: "in_review", to: "approved", roles: ADMIN, label: "Approve" },

  // Design (Phase 2)
  { from: "approved", to: "design_generating", roles: SYSTEM, label: "Start design" },
  { from: "design_generating", to: "design_internal_review", roles: SYSTEM, label: "Design ready" },
  { from: "design_generating", to: "design_failed", roles: SYSTEM, label: "Design failed" },
  { from: "design_failed", to: "design_generating", roles: ADMIN, label: "Retry design" },
  { from: "design_internal_review", to: "design_generating", roles: STAFF, label: "Regenerate design" },
  { from: "design_internal_review", to: "design_client_review", roles: STAFF, label: "Send preview to client" },
  // Only when client approval is OFF for the project (re-checked when the status is written).
  { from: "design_internal_review", to: "design_approved", roles: ADMIN, label: "Approve & build" },
  { from: "design_client_review", to: "design_revision", roles: CLIENT_OR_ADMIN, label: "Request design changes" },
  { from: "design_revision", to: "design_generating", roles: STAFF, label: "Apply revision with AI" },
  { from: "design_revision", to: "design_internal_review", roles: STAFF, label: "Revision applied" },
  { from: "design_client_review", to: "design_approved", roles: CLIENT_OR_ADMIN, label: "Approve design" },

  // Build (Phase 3)
  { from: "design_approved", to: "provisioning", roles: SYSTEM, label: "Start provisioning" },
  { from: "provisioning", to: "building", roles: SYSTEM, label: "WordPress ready" },
  { from: "provisioning", to: "build_failed", roles: SYSTEM, label: "Provisioning failed" },
  { from: "building", to: "build_failed", roles: SYSTEM, label: "Build failed" },
  { from: "build_failed", to: "provisioning", roles: ADMIN, label: "Retry build" },
  { from: "building", to: "qa", roles: SYSTEM, label: "Build done" },
  { from: "qa", to: "building", roles: ADMIN, label: "Rebuild site" },
  { from: "qa_failed", to: "building", roles: ADMIN, label: "Rebuild site" },
  { from: "ready_for_launch", to: "qa", roles: ADMIN, label: "Re-run QA" },
  { from: "ready_for_launch", to: "building", roles: ADMIN, label: "Rebuild site" },

  // QA + launch (Phase 4)
  { from: "qa", to: "qa_failed", roles: SYSTEM, label: "QA failed" },
  { from: "qa_failed", to: "qa", roles: ADMIN, label: "Re-run QA" },
  { from: "qa", to: "ready_for_launch", roles: SYSTEM, label: "QA passed" },
  { from: "ready_for_launch", to: "launching", roles: ADMIN, label: "Launch" },
  { from: "launching", to: "live", roles: SYSTEM, label: "Site is live" },
  { from: "launching", to: "ready_for_launch", roles: SYSTEM, label: "Launch failed" },
];

/** Any non-terminal status can go on hold or be cancelled by an Admin. */
export function findTransition(from: ProjectStatus, to: ProjectStatus): TransitionRule | undefined {
  if (to === "on_hold" && from !== "on_hold" && !TERMINAL_STATUSES.includes(from)) {
    return { from, to, roles: ADMIN, label: "Put on hold" };
  }
  if (to === "cancelled" && !TERMINAL_STATUSES.includes(from)) {
    return { from, to, roles: ADMIN, label: "Cancel project", requiresReason: true };
  }
  return TRANSITIONS.find((t) => t.from === from && t.to === to);
}

export interface TransitionRequest {
  to: ProjectStatus;
  actorType: ActorType;
  actorId: string | null;
  actorRole: Role | null;
  reason?: string;
  meta?: Record<string, unknown>;
}

/** Returns an error message, or null when the transition is allowed. */
export function checkTransition(
  from: ProjectStatus,
  req: TransitionRequest,
  previousStatus?: ProjectStatus | null,
): string | null {
  // Resume from hold → back to the status it had before.
  if (from === "on_hold") {
    if (req.to === "cancelled") {
      return req.actorRole && ADMIN.includes(req.actorRole) ? null : "Only Admins can cancel";
    }
    if (req.to !== previousStatus) return `On-hold projects can only resume to "${previousStatus}"`;
    return req.actorRole && ADMIN.includes(req.actorRole) ? null : "Only Admins can resume a project";
  }

  const rule = findTransition(from, req.to);
  if (!rule) return `Cannot move from "${from}" to "${req.to}"`;

  // The system (workflow engine) may perform any valid transition.
  if (req.actorType === "system") return null;
  if (rule.roles.length === 0) return `"${rule.label}" is done automatically by the system`;
  if (!req.actorRole || !rule.roles.includes(req.actorRole)) {
    return `Your role cannot "${rule.label}"`;
  }
  if (rule.requiresReason && !req.reason?.trim()) return `"${rule.label}" needs a reason`;
  return null;
}

/** Transitions a given role can trigger from a status (for rendering buttons). */
export function availableTransitions(from: ProjectStatus, role: Role): TransitionRule[] {
  return TRANSITIONS.filter((t) => t.from === from && t.roles.includes(role));
}

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  in_review: "In review",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  approved: "Approved",
  design_generating: "Designing",
  design_failed: "Design failed",
  design_internal_review: "Design — internal review",
  design_client_review: "Design — client review",
  design_revision: "Design revision",
  design_approved: "Design approved",
  provisioning: "Provisioning",
  building: "Building",
  build_failed: "Build failed",
  qa: "QA",
  qa_failed: "QA failed",
  ready_for_launch: "Ready for launch",
  launching: "Launching",
  live: "Live",
  on_hold: "On hold",
  cancelled: "Cancelled",
};

/** Kanban columns for the admin pipeline. */
export const PIPELINE_COLUMNS: { key: string; title: string; statuses: ProjectStatus[] }[] = [
  { key: "intake", title: "Client filling form", statuses: ["draft", "changes_requested"] },
  { key: "review", title: "To review", statuses: ["submitted", "in_review"] },
  { key: "approved", title: "Approved", statuses: ["approved"] },
  {
    key: "design",
    title: "Design",
    statuses: [
      "design_generating",
      "design_failed",
      "design_internal_review",
      "design_client_review",
      "design_revision",
      "design_approved",
    ],
  },
  { key: "build", title: "Build & QA", statuses: ["provisioning", "building", "build_failed", "qa", "qa_failed"] },
  { key: "launch", title: "Launch", statuses: ["ready_for_launch", "launching", "live"] },
  { key: "closed", title: "On hold / closed", statuses: ["on_hold", "rejected", "cancelled"] },
];

export const projectWorkflowId = (projectId: string) => `project-${projectId}`;
export const TASK_QUEUE = "acfb-main";
