/**
 * Phase 1 schema — see docs/05-data-model.md.
 * Design, site, QA and agent tables are added in later phases.
 */
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { PROJECT_STATUSES, ROLES } from "@acfb/shared";
import type { DesignSpec } from "@acfb/design-spec";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const roleEnum = pgEnum("role", ROLES);
export const projectStatusEnum = pgEnum("project_status", PROJECT_STATUSES);
export const actorTypeEnum = pgEnum("actor_type", ["user", "system", "ai_agent"]);
export const assetKindEnum = pgEnum("asset_kind", ["upload", "stock", "generated"]);
export const approvalKindEnum = pgEnum("approval_kind", ["cc_form", "design_page", "design_full", "launch", "agent_change"]);
export const approvalDecisionEnum = pgEnum("approval_decision", ["approved", "changes_requested", "rejected"]);
export const workflowRunStatusEnum = pgEnum("workflow_run_status", ["running", "completed", "failed"]);

/* ---------------- Better Auth core tables ---------------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------------- Tenancy ---------------- */

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  /** Partner ID (PID), e.g. "PRBS": shown to people, used in URLs and the public form link. Filled from the name by a trigger (migration 0021). */
  pid: text("pid").notNull().unique().default(""),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  ...timestamps,
});

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    /** Client ID (AG-ID), e.g. "AG-N4XKQL3VLL": shown to people and used in URLs. Unique across the platform (migration 0021). */
    agId: text("ag_id").notNull().unique().default(sql`acfb_ag_id()`),
    /** The partner's own reference for this business (their CRM / billing), optional. Unique within the partner. */
    customerId: text("customer_id"),
    businessName: text("business_name").notNull(),
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    /** Where the client came from: "manual" (added by staff) or "cc_form" (a lead from the partner's public CC form). */
    source: text("source").$type<"manual" | "cc_form">().notNull().default("manual"),
    ...timestamps,
  },
  (t) => [index("clients_org_idx").on(t.organizationId), uniqueIndex("clients_org_customer_uq").on(t.organizationId, t.customerId)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    role: roleEnum("role").notNull(),
    /** Set when role = client: limits the user to this client's projects. */
    clientId: uuid("client_id").references(() => clients.id),
    ...timestamps,
  },
  (t) => [uniqueIndex("memberships_user_org_uq").on(t.userId, t.organizationId)],
);

/* ---------------- Projects & intake ---------------- */

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id),
    name: text("name").notNull(),
    /** Order ID, e.g. "ORD-100042": made automatically for every website; shown to people and used in URLs (migration 0021). */
    orderId: text("order_id").notNull().unique().default(sql`acfb_order_id()`),
    industry: text("industry"),
    /** Written ONLY by the Temporal ProjectWorkflow (see CLAUDE.md). */
    status: projectStatusEnum("status").notNull().default("draft"),
    previousStatus: projectStatusEnum("previous_status"),
    revisionRound: integer("revision_round").notNull().default(0),
    revisionLimit: integer("revision_limit").notNull().default(2),
    assignedTo: text("assigned_to").references(() => user.id),
    /** Design version the client approved (locked; the build uses it). */
    approvedDesignId: uuid("approved_design_id"),
    /** Design version currently shown for review. */
    currentDesignId: uuid("current_design_id"),
    /**
     * Must the client approve the design before WordPress is built?
     * null = use the agency default (organizations.settings.requireClientApproval, default true).
     * false = an Admin approves in internal review and the build starts ("Approve & build").
     */
    requireClientApproval: boolean("require_client_approval"),
    /**
     * How much AI review the design gets: "fast" | "standard" | "best" (see @acfb/db/settings).
     * null = use the agency default (organizations.settings.designSpeed, default "best").
     */
    designSpeed: text("design_speed"),
    ...timestamps,
  },
  // One website (order) per client: a second website for the same business is a new client + order (migration 0022).
  (t) => [index("projects_org_status_idx").on(t.organizationId, t.status), uniqueIndex("projects_client_uq").on(t.clientId)],
);

export interface FieldReviewNote {
  fieldId: string;
  label: string;
  note: string;
}

/**
 * CC form answers. One mutable draft row (is_draft = true) per project,
 * plus immutable submitted versions (version 1, 2, 3…).
 */
export const formSubmissions = pgTable(
  "form_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    version: integer("version").notNull(),
    templateVersion: text("template_version").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    completeness: integer("completeness").notNull().default(0),
    isDraft: boolean("is_draft").notNull().default(true),
    submittedBy: text("submitted_by").references(() => user.id),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewNotes: jsonb("review_notes").$type<FieldReviewNote[]>().notNull().default([]),
    ...timestamps,
  },
  (t) => [uniqueIndex("form_submissions_project_version_uq").on(t.projectId, t.version)],
);

export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    kind: assetKindEnum("kind").notNull().default("upload"),
    tag: text("tag"),
    fileName: text("file_name").notNull(),
    storageKey: text("storage_key").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    sourceMeta: jsonb("source_meta").$type<Record<string, unknown>>(),
    uploadedBy: text("uploaded_by").references(() => user.id),
    ...timestamps,
  },
  (t) => [index("assets_project_idx").on(t.projectId)],
);

/** Append-only record of approvals / decisions. */
export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    kind: approvalKindEnum("kind").notNull(),
    targetId: uuid("target_id"),
    pageSlug: text("page_slug"),
    decision: approvalDecisionEnum("decision").notNull(),
    /** Signed-in user; null when a guest decided through a public review link. */
    byUserId: text("by_user_id").references(() => user.id),
    onBehalfOf: text("on_behalf_of").references(() => user.id),
    reviewLinkId: uuid("review_link_id"),
    guestName: text("guest_name"),
    guestEmail: text("guest_email"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("approvals_project_idx").on(t.projectId)],
);

/* ---------------- System ---------------- */

export const formTemplates = pgTable(
  "form_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull(),
    version: integer("version").notNull(),
    schema: jsonb("schema").$type<Record<string, unknown>>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("form_templates_key_version_uq").on(t.key, t.version)],
);

export const workflowRuns = pgTable(
  "workflow_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    workflowType: text("workflow_type").notNull(),
    temporalWorkflowId: text("temporal_workflow_id").notNull(),
    temporalRunId: text("temporal_run_id"),
    status: workflowRunStatusEnum("status").notNull().default("running"),
    currentStep: text("current_step"),
    ...timestamps,
  },
  (t) => [index("workflow_runs_project_idx").on(t.projectId)],
);

/** Append-only. Never update or delete rows (see CLAUDE.md). */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    actorType: actorTypeEnum("actor_type").notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_logs_entity_idx").on(t.entityType, t.entityId), index("audit_logs_org_created_idx").on(t.organizationId, t.createdAt)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.readAt)],
);

/* ---------------- Design (Phase 2) ---------------- */

export const designSourceEnum = pgEnum("design_source", ["ai_generate", "ai_revision", "starter", "manual_edit", "agent_edit"]);
export const designStatusEnum = pgEnum("design_status", ["generating", "ready", "failed", "superseded"]);

export interface DesignIssue {
  level: "error" | "warning";
  path: string;
  message: string;
}

export interface AiUsageStep {
  model: string;
  inputTokens: number;
  /** Includes Gemini's thinking tokens (billed as output). */
  outputTokens: number;
  calls: number;
  durationMs: number;
}

export interface AiUsage {
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  durationMs: number;
  calls: number;
  /** Per step ("design", "review", "revision"…), for the usage report. */
  steps?: Record<string, AiUsageStep>;
}

/** Immutable design versions (full Design Spec per row). */
export const designs = pgTable(
  "designs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    version: integer("version").notNull(),
    spec: jsonb("spec").$type<DesignSpec>(),
    source: designSourceEnum("source").notNull(),
    parentDesignId: uuid("parent_design_id"),
    status: designStatusEnum("status").notNull().default("generating"),
    /** Validation warnings + self-review notes for the Admin. */
    issues: jsonb("issues").$type<DesignIssue[]>().notNull().default([]),
    selfReview: jsonb("self_review").$type<{ loops: number; fixed: string[]; remaining: string[]; skipped?: string }>(),
    /** { [pageSlug]: { "375": key, "768": key, "1440": key } } — S3 keys */
    screenshots: jsonb("screenshots").$type<Record<string, Record<string, string>>>(),
    aiUsage: jsonb("ai_usage").$type<AiUsage>(),
    error: text("error"),
    createdBy: text("created_by"),
    ...timestamps,
  },
  (t) => [uniqueIndex("designs_project_version_uq").on(t.projectId, t.version)],
);

export interface CommentAttachment {
  assetId: string;
  name: string;
  mime: string;
  bytes: number;
}

export interface CommentDrawing {
  sectionId: string | null;
  strokes: { tool: "pen" | "highlighter"; color: string; points: [number, number][] }[];
}

export interface CommentScreenshot {
  assetId: string;
  width: number;
  height: number;
  /** Where the pin is inside the screenshot (px), to frame thumbnails on it. */
  pin?: { x: number; y: number };
  /** Anchor it was taken for (a moved pin gets a new screenshot). */
  anchor: { xPct: number; yPct: number; viewport: number } | null;
  takenAt: string;
}

export interface CommentAiOutcome {
  done: boolean;
  /** One short sentence for the client: what changed, or why it wasn't changed. */
  change: string;
  /** The design version this outcome belongs to (the AI revision). */
  designId: string;
  at: string;
}

export const commentPriorityEnum = pgEnum("comment_priority", ["none", "low", "medium", "high"]);

export const designComments = pgTable(
  "design_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    designId: uuid("design_id")
      .notNull()
      .references(() => designs.id),
    pageSlug: text("page_slug").notNull(),
    sectionId: text("section_id"),
    /** Pin position inside the section, in % of its box, plus the viewport it was made on. */
    anchor: jsonb("anchor").$type<{ xPct: number; yPct: number; viewport: number }>(),
    body: text("body").notNull(),
    /** Signed-in author; null when a guest commented through a public review link. */
    authorId: text("author_id").references(() => user.id),
    reviewLinkId: uuid("review_link_id"),
    guestName: text("guest_name"),
    guestEmail: text("guest_email"),
    parentId: uuid("parent_id"),
    round: integer("round").notNull().default(0),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedInDesignId: uuid("resolved_in_design_id"),
    /** Set when someone on the team marked it done by hand ("Mark as done": no design change). */
    resolvedBy: text("resolved_by").references(() => user.id),
    /** markup.io-style priority; the AI applies high-priority comments first. */
    priority: commentPriorityEnum("priority").notNull().default("none"),
    /** Files attached to the comment (assets, tag "comment"). Images also go to the AI. */
    attachments: jsonb("attachments").$type<CommentAttachment[]>().notNull().default([]),
    /** Pen / highlighter marks drawn on the design, in % of the section box (like pins). */
    drawing: jsonb("drawing").$type<CommentDrawing>(),
    /** Screenshot of the spot (pin + drawing marked), taken by the worker right after the comment. */
    screenshot: jsonb("screenshot").$type<CommentScreenshot>(),
    /** What the AI did with this comment in the last revision (per-pin summary, or why not). */
    aiOutcome: jsonb("ai_outcome").$type<CommentAiOutcome>(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    /** Soft delete: hidden everywhere, kept for History (and Undo). */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("design_comments_project_idx").on(t.projectId), index("design_comments_design_idx").on(t.designId)],
);

/**
 * Public design-review links (no login, like markup.io). The token is stored hashed for lookup
 * and encrypted so staff can copy the link again; revoked or expired links stop working.
 */
export const reviewLinks = pgTable(
  "review_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    tokenHash: text("token_hash").notNull().unique(),
    tokenEnc: text("token_enc").notNull(),
    createdBy: text("created_by").references(() => user.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("review_links_project_idx").on(t.projectId)],
);

/* ---------------- Sites (Phase 3) ---------------- */

export const siteStatusEnum = pgEnum("site_status", ["provisioning", "ready", "live", "error", "archived"]);
export const envNameEnum = pgEnum("env_name", ["staging", "live"]);
export const deploymentTriggerEnum = pgEnum("deployment_trigger", ["build", "agent", "restore", "manual", "promote"]);
export const runStatusEnum = pgEnum("run_status", ["running", "success", "failed"]);
export const snapshotReasonEnum = pgEnum("snapshot_reason", ["provisioned", "built", "pre_agent", "pre_restore", "pre_build", "launch", "pre_publish", "published", "nightly", "manual"]);

export const sites = pgTable("sites", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id),
  projectId: uuid("project_id")
    .notNull()
    .unique()
    .references(() => projects.id),
  slug: text("slug").notNull().unique(),
  gitRepoPath: text("git_repo_path").notNull(),
  wpAdminUser: text("wp_admin_user").notNull(),
  /** Encrypted with APP_ENCRYPTION_KEY (packages/shared/src/secret.ts). */
  wpAdminPasswordEnc: text("wp_admin_password_enc").notNull(),
  status: siteStatusEnum("status").notNull().default("provisioning"),
  ...timestamps,
});

export const siteEnvironments = pgTable(
  "site_environments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id),
    name: envNameEnum("name").notNull(),
    host: text("host").notNull(),
    url: text("url").notNull(),
    containerName: text("container_name").notNull(),
    volumeName: text("volume_name").notNull(),
    dbName: text("db_name").notNull(),
    dbUser: text("db_user").notNull(),
    dbPasswordEnc: text("db_password_enc").notNull(),
    /** Asset id → WordPress attachment id (so rebuilds don't re-upload). */
    media: jsonb("media").$type<Record<string, number>>().notNull().default({}),
    /** Completed provisioning steps (idempotent retries skip these). */
    steps: jsonb("steps").$type<string[]>().notNull().default([]),
    currentStep: text("current_step"),
    themeCommit: text("theme_commit"),
    designId: uuid("design_id"),
    /**
     * WordPress content as exported at the last WP-edit sync (theme tools/export.php). Null right
     * after an import (the content then equals the import payload of designId). The next sync
     * diffs against this, so only edits made since are merged into the design.
     */
    wpBaseline: jsonb("wp_baseline"),
    wpVersion: text("wp_version"),
    phpVersion: text("php_version"),
    lastBuiltAt: timestamp("last_built_at", { withTimezone: true }),
    /** Live only: wp-admin is read-only except until this time (Admin unlock from the dashboard). */
    unlockedUntil: timestamp("unlocked_until", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("site_env_site_name_uq").on(t.siteId, t.name)],
);

export const deployments = pgTable(
  "deployments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    environmentId: uuid("environment_id")
      .notNull()
      .references(() => siteEnvironments.id),
    designId: uuid("design_id"),
    fromCommit: text("from_commit"),
    toCommit: text("to_commit"),
    trigger: deploymentTriggerEnum("trigger").notNull(),
    status: runStatusEnum("status").notNull().default("running"),
    log: jsonb("log").$type<{ at: string; step: string; ok: boolean; detail?: string }[]>().notNull().default([]),
    error: text("error"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("deployments_env_idx").on(t.environmentId)],
);

export const snapshots = pgTable(
  "snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    environmentId: uuid("environment_id")
      .notNull()
      .references(() => siteEnvironments.id),
    reason: snapshotReasonEnum("reason").notNull(),
    resticSnapshotId: text("restic_snapshot_id").notNull(),
    themeCommit: text("theme_commit"),
    designId: uuid("design_id"),
    /** The environment's WP-edit sync baseline when the snapshot was taken (restored with it). */
    wpBaseline: jsonb("wp_baseline"),
    sizeBytes: integer("size_bytes"),
    note: text("note"),
    createdBy: text("created_by"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("snapshots_env_idx").on(t.environmentId)],
);

/* ---------------- QA + AI agent (Phase 4) ---------------- */

export const qaStatusEnum = pgEnum("qa_status", ["running", "passed", "failed", "error"]);

export interface QaCheck {
  id: string;
  category: "visual" | "accessibility" | "performance" | "seo" | "links" | "forms" | "content" | "errors";
  page: string | null;
  viewport: number | null;
  level: "pass" | "warning" | "fail";
  title: string;
  detail?: string;
  value?: number;
  /** S3 keys (diff images, screenshots). */
  files?: Record<string, string>;
}

export const qaRuns = pgTable(
  "qa_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    environmentId: uuid("environment_id")
      .notNull()
      .references(() => siteEnvironments.id),
    designId: uuid("design_id"),
    status: qaStatusEnum("status").notNull().default("running"),
    checks: jsonb("checks").$type<QaCheck[]>().notNull().default([]),
    summary: jsonb("summary").$type<{ pass: number; warning: number; fail: number; scores?: Record<string, number> }>(),
    currentStep: text("current_step"),
    error: text("error"),
    triggeredBy: text("triggered_by"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("qa_runs_project_idx").on(t.projectId)],
);

export const agentStatusEnum = pgEnum("agent_status", ["planning", "working", "awaiting_approval", "applied", "discarded", "failed"]);

export interface AgentOperation {
  op: "edit_section" | "add_section" | "remove_section" | "update_tokens" | "update_header" | "update_footer" | "fill_stock_photos";
  page?: string;
  sectionId?: string;
  sectionType?: string;
  afterSectionId?: string | null;
  instruction: string;
  /** Filled after execution. */
  result?: "done" | "skipped" | "failed";
  note?: string;
}

export interface SpecChange {
  path: string;
  label: string;
  before: unknown;
  after: unknown;
}

export const agentSessions = pgTable(
  "agent_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    /** The site environment edited; null for a design-stage chat edit (no WordPress yet). */
    environmentId: uuid("environment_id").references(() => siteEnvironments.id),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id),
    request: text("request").notNull(),
    status: agentStatusEnum("status").notNull().default("planning"),
    plan: jsonb("plan").$type<AgentOperation[]>().notNull().default([]),
    summary: text("summary"),
    changes: jsonb("changes").$type<SpecChange[]>().notNull().default([]),
    baseDesignId: uuid("base_design_id"),
    resultDesignId: uuid("result_design_id"),
    preSnapshotId: uuid("pre_snapshot_id"),
    /** { [page]: { before: key, after: key } } — 1440px screenshots in S3. */
    screenshots: jsonb("screenshots").$type<Record<string, { before?: string; after?: string }>>(),
    aiUsage: jsonb("ai_usage").$type<AiUsage>(),
    error: text("error"),
    decidedBy: text("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("agent_sessions_project_idx").on(t.projectId)],
);

/** Every step the agent takes (append-only). */
export const agentActions = pgTable(
  "agent_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => agentSessions.id),
    seq: integer("seq").notNull(),
    tool: text("tool").notNull(),
    input: jsonb("input"),
    output: jsonb("output"),
    ok: boolean("ok").notNull().default(true),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("agent_actions_session_idx").on(t.sessionId, t.seq)],
);

/* ---------------- Ops agent (docs/09) ---------------- */

/** What the ops agent says about an incident (rule-based or AI). */
export interface OpsExplanation {
  /** One plain sentence: what went wrong. */
  cause: string;
  /** Part of the platform: "ai-generator" | "validator" | "section" | "qa-check" | "wordpress" | "infra" | "gemini" | "content" | "unknown". */
  component: string;
  /** What to do now / what to fix so it doesn't happen again. */
  fix: string;
  /** Is pressing Retry likely to work as-is? */
  retry: boolean;
  severity: "low" | "medium" | "high";
}

/**
 * One failure or weak result, explained (design_failed, build_failed, qa_failed, starter fallback).
 * Written by the worker; Admins mark it resolved / ignored.
 */
export const opsIncidents = pgTable(
  "ops_incidents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    projectId: uuid("project_id").references(() => projects.id),
    designId: uuid("design_id"),
    /** What raised it (the status-change audit row id): one incident per failure, even if triage retries. */
    triggerId: text("trigger_id").notNull(),
    /** design | build | qa | fallback */
    kind: text("kind").notNull(),
    /** Groups the same problem across projects (e.g. "qa:color-contrast", "design:gemini-unavailable"). */
    fingerprint: text("fingerprint").notNull(),
    title: text("title").notNull(),
    /** The small evidence pack the explanation is based on (no secrets). */
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    explanation: jsonb("explanation").$type<OpsExplanation>(),
    /** rule = known cause (no AI) · ai = Gemini Flash · none = AI unavailable / over budget */
    source: text("source").notNull().default("rule"),
    /** open | resolved | ignored */
    state: text("state").notNull().default("open"),
    resolvedBy: text("resolved_by").references(() => user.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    aiUsage: jsonb("ai_usage").$type<AiUsage>(),
    ...timestamps,
  },
  (t) => [
    index("ops_incidents_org_created_idx").on(t.organizationId, t.createdAt),
    index("ops_incidents_fingerprint_idx").on(t.fingerprint),
    uniqueIndex("ops_incidents_trigger_uq").on(t.triggerId),
  ],
);

/** Once-a-day summary per agency (numbers + a short AI summary). */
export const opsDigests = pgTable(
  "ops_digests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    /** The day covered (agency-local midnight to midnight; UTC for now). */
    day: date("day").notNull(),
    stats: jsonb("stats").$type<Record<string, unknown>>().notNull(),
    summary: jsonb("summary").$type<{ headline: string; points: string[]; fixes: string[] }>(),
    source: text("source").notNull().default("rule"),
    aiUsage: jsonb("ai_usage").$type<AiUsage>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ops_digests_org_day_uq").on(t.organizationId, t.day)],
);
