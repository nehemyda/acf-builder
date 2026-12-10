import { auditLogs, db, user, and, desc, eq } from "@acfb/db";
import { STATUS_LABELS, type ProjectStatus } from "@acfb/shared";
import { timeAgo } from "@/lib/utils";

const ACTION_LABELS: Record<string, string> = {
  "project.created": "Project created",
  "asset.uploaded": "File uploaded",
  "approval.recorded": "Decision recorded",
  "client.created": "Client created",
};

const FIELD_LABELS: Record<string, string> = {
  businessName: "business name",
  contactName: "contact name",
  contactEmail: "contact email",
  contactPhone: "phone",
  customerId: "Customer ID",
};

export function describeAudit(action: string, after: unknown, meta: unknown): string {
  if (action === "project.status_changed") {
    const to = (after as { status?: ProjectStatus })?.status;
    const label = (meta as { label?: string })?.label;
    return `${label ?? "Status changed"} → ${to ? STATUS_LABELS[to] : "?"}`;
  }
  if (action === "client.customer_id_changed") return `Customer ID set to ${(after as { customerId?: string | null })?.customerId ?? "none"}`;
  if (action === "client.updated") return `Client details changed: ${Object.keys((after as object) ?? {}).map((k) => FIELD_LABELS[k] ?? k).join(", ")}`;
  if (action === "client.login_added") return `Portal login added: ${(after as { email?: string })?.email ?? "?"}`;
  if (action === "client.login_removed") return `Portal login removed: ${(after as { email?: string })?.email ?? "?"}`;
  if (action === "client.login_password_reset") return `New password set for ${(after as { email?: string })?.email ?? "a login"}`;
  if (action === "partner.updated") return "Partner profile or brand changed";
  if (action === "team.member_added") return `Team member added: ${(after as { email?: string })?.email ?? "?"} (${(after as { role?: string })?.role ?? "?"})`;
  if (action === "team.member_removed") return `Team member removed: ${(after as { email?: string })?.email ?? "?"}`;
  if (action === "team.role_changed") return `${(after as { email?: string })?.email ?? "Team member"} is now ${(after as { role?: string })?.role ?? "?"}`;
  if (action === "team.password_reset") return `New password set for ${(after as { email?: string })?.email ?? "a team member"}`;
  if (action === "partner.pid_changed") return `Partner ID changed to ${(after as { pid?: string })?.pid ?? "?"}`;
  if (action === "asset.uploaded") return `Uploaded ${(after as { fileName?: string })?.fileName ?? "a file"}`;
  if (action === "design.generated" || action === "design.revised") {
    const a = after as { version?: number; source?: string };
    const kind = a.source === "starter" ? "Starter design" : action === "design.revised" ? "AI revision" : "AI design";
    return `${kind} v${a.version ?? "?"} created`;
  }
  if (action === "project.revision_round_granted") return "Extra revision round granted";
  if (action === "project.client_approval_changed") {
    const v = (after as { requireClientApproval?: boolean | null })?.requireClientApproval;
    return `Client approval set to ${v === null || v === undefined ? "agency default" : v ? "on" : "off"}`;
  }
  if (action === "agency.settings_changed") {
    const a = after as { requireClientApproval?: boolean; designSpeed?: string };
    if (a?.designSpeed) return `Agency default design speed: ${a.designSpeed}`;
    return `Agency default: client approval ${a?.requireClientApproval ? "on" : "off"}`;
  }
  if (action === "project.design_speed_changed") return `Design speed set to ${(after as { designSpeed?: string | null })?.designSpeed ?? "agency default"}`;
  if (action === "ops.incident_created") {
    const a = after as { kind?: string; source?: string };
    const how = { rule: "known cause", cached: "seen before", ai: "explained by AI", none: "not explained" }[a?.source ?? ""] ?? "";
    return `Ops agent logged a ${a?.kind === "fallback" ? "starter fallback" : `${a?.kind ?? ""} failure`}${how ? ` (${how})` : ""}`;
  }
  if (action === "ops.incident_state_changed") return `Incident marked ${(after as { state?: string })?.state ?? "changed"}`;
  if (action === "ops.digest_created") return `Daily ops digest written for ${(after as { day?: string })?.day ?? "a day"}`;
  if (action === "site.wp_edits_synced") {
    const a = after as { version?: number; changes?: string[] };
    const n = a?.changes?.length ?? 0;
    return `Kept ${n} edit${n === 1 ? "" : "s"} made in WordPress (design v${a?.version ?? "?"})${n ? `: ${a!.changes!.slice(0, 3).map((c) => c.replace(/^\w+: /, "")).join("; ")}${n > 3 ? "…" : ""}` : ""}`;
  }
  if (action.startsWith("comment.")) {
    const verb = { "comment.edited": "edited", "comment.moved": "moved", "comment.deleted": "deleted", "comment.restored": "restored", "comment.marked_done": "marked done by hand (no design change)", "comment.reopened": "reopened" }[action] ?? "changed";
    return `Design comment ${verb}`;
  }
  if (action === "review_link.created") return "Client review link created";
  if (action === "review_link.revoked") return "Client review link revoked";
  if (action === "review_link.guest_joined") {
    const a = after as { name?: string; email?: string };
    return `${a?.name ?? "A guest"} (${a?.email ?? "?"}) opened the review link`;
  }
  if (action === "site.created") return "WordPress site created";
  if (action === "site.credentials_viewed") return "WordPress password viewed";
  if (action === "design.chat_edit") return "Design changed in the AI chat";
  if (action === "design.chat_undone") return "AI chat change undone";
  if (action === "design.content_updated") return "Content changes applied to the design";
  if (action === "form.edited_by_staff") return "Content edited by staff";
  if (action === "site.wp_admin_login") return "Logged in to wp-admin (one-click)";
  if (action === "site.live_unlocked") return `Live wp-admin unlocked for ${(meta as { minutes?: number } | null)?.minutes ?? 30} min`;
  if (action === "site.live_locked") return "Live wp-admin locked again";
  if (action === "site.plugins_updated") return "Plugins updated on staging";
  if (action === "site.plugins_update_failed") return "Plugin update failed (staging restored)";
  if (action === "snapshot.created") return "Manual snapshot taken";
  if (action === "snapshot.restored") return "Snapshot restored";
  if (action === "site.launched") return "Site launched (live)";
  if (action === "site.published") return "Staging published to live";
  if (action === "site.publish_failed") return "Publish to live failed (live restored)";
  if (action === "agent.change_applied") return `AI change approved: “${String((after as { request?: string })?.request ?? "").slice(0, 60)}”`;
  if (action === "agent.change_discarded") return `AI change discarded: “${String((after as { request?: string })?.request ?? "").slice(0, 60)}”`;
  return ACTION_LABELS[action] ?? action;
}

/** Actor shown for guests on a public review link (no user account). */
function guestLabel(meta: unknown, after: unknown): string {
  const g = (meta as { guest?: { name?: string } } | null)?.guest ?? ((meta as { reviewLinkId?: string } | null)?.reviewLinkId ? (after as { name?: string } | null) : null);
  return g?.name ? `${g.name} (review link)` : "Unknown";
}

/** Project history from the append-only audit log. */
export async function ProjectHistory({ projectId, organizationId, limit = 30 }: { projectId: string; organizationId: string; limit?: number }) {
  const rows = await db
    .select({ a: auditLogs, actorName: user.name })
    .from(auditLogs)
    .leftJoin(user, eq(user.id, auditLogs.actorId))
    .where(and(eq(auditLogs.organizationId, organizationId), eq(auditLogs.entityType, "project"), eq(auditLogs.entityId, projectId)))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);

  if (rows.length === 0) return <p className="text-sm text-muted">No history yet.</p>;
  return (
    <ol className="relative space-y-4 border-l border-border pl-4">
      {rows.map(({ a, actorName }) => {
        const reason = (a.meta as { reason?: string | null } | null)?.reason;
        return (
          <li key={a.id} className="text-sm">
            <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-primary" />
            <div className="font-medium">{describeAudit(a.action, a.after, a.meta)}</div>
            <div className="text-xs text-muted">
              {a.actorType === "system" ? "System" : a.actorType === "ai_agent" ? "AI agent" : actorName ?? guestLabel(a.meta, a.after)} · {timeAgo(a.createdAt)}
            </div>
            {reason && <div className="mt-1 rounded-md bg-background px-2 py-1 text-xs">“{reason}”</div>}
          </li>
        );
      })}
    </ol>
  );
}
