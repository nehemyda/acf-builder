import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { agentActions, agentSessions, and, db, desc, eq, inArray, siteEnvironments, sites, user } from "@acfb/db";
import { isAdmin, type ProjectStatus } from "@acfb/shared";
import { PageHeader, StatusBadge } from "@/components/ui";
import { getAccessibleProject, requireStaff } from "@/lib/session";
import { AgentChat, type ChatStage, type SessionView } from "./workspace";

export const metadata = { title: "Edit with AI" };

const DESIGN: ProjectStatus[] = ["design_internal_review", "design_revision", "design_client_review", "design_generating"];
const SITE: ProjectStatus[] = ["qa", "qa_failed", "ready_for_launch", "live"];

/** AI chat for a project: design stage (new design versions) or built site (staging edits). */
export default async function AgentPage({ params }: PageProps<"/admin/projects/[id]/agent">) {
  const u = await requireStaff();
  const { id } = await params;
  const p = await getAccessibleProject(u, id);
  if (!p) notFound();

  const stage: ChatStage = DESIGN.includes(p.status) ? "design" : SITE.includes(p.status) ? "site" : "none";
  const rows = await db
    .select({ s: agentSessions, by: user.name })
    .from(agentSessions)
    .leftJoin(user, eq(user.id, agentSessions.requestedBy))
    .where(eq(agentSessions.projectId, p.id))
    .orderBy(desc(agentSessions.createdAt))
    .limit(30);
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, p.id) });
  const envs = site ? await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) }) : [];
  const staging = envs.find((e) => e.name === "staging");
  const live = envs.find((e) => e.name === "live");
  // The WordPress-edit check each site chat ran before planning (agentSyncStep → agent_actions "wp.sync").
  const syncs = rows.length
    ? await db
        .select({ sessionId: agentActions.sessionId, output: agentActions.output })
        .from(agentActions)
        .where(and(inArray(agentActions.sessionId, rows.map((r) => r.s.id)), eq(agentActions.tool, "wp.sync")))
    : [];
  const syncOf = (id: string) => {
    const o = syncs.find((x) => x.sessionId === id)?.output as { changes?: string[]; warnings?: string[] } | undefined;
    return o ? { changes: o.changes ?? [], warnings: o.warnings ?? [] } : null;
  };
  const file = (key?: string) => (key ? `/api/projects/${p.id}/files?key=${encodeURIComponent(key)}` : undefined);

  const view = (r: (typeof rows)[number]): SessionView => ({
    id: r.s.id,
    kind: r.s.environmentId ? "site" : "design",
    request: r.s.request,
    status: r.s.status,
    summary: r.s.summary,
    plan: r.s.plan,
    changes: r.s.changes,
    error: r.s.error,
    by: r.by ?? "—",
    createdAt: r.s.createdAt.toISOString(),
    usage: r.s.aiUsage ? `${r.s.aiUsage.calls} AI calls · ${Math.round(((r.s.aiUsage.inputTokens ?? 0) + (r.s.aiUsage.outputTokens ?? 0)) / 1000)}k tokens` : null,
    shots: Object.entries(r.s.screenshots ?? {}).map(([page, v]) => ({ page, before: file(v.before), after: file(v.after) })),
    resultDesignId: r.s.resultDesignId,
    wpSync: syncOf(r.s.id),
  });

  return (
    <>
      <Link href={`/admin/projects/${p.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ChevronLeft size={14} /> {p.name}
      </Link>
      <PageHeader
        title="Edit with AI"
        subtitle={
          stage === "design"
            ? "Chat with the AI to change the design before it's built. Each message makes a new design version straight away — undo it if you don't like it."
            : "Chat with the AI to change the built website. Each message edits the staging copy (backup first). Keep or undo it; the live site only changes when you publish."
        }
        actions={<StatusBadge status={p.status} />}
      />
      <AgentChat
        projectId={p.id}
        stage={stage}
        projectStatus={p.status}
        canEdit={stage === "design" || isAdmin(u.role)}
        currentDesignId={p.currentDesignId}
        stagingUrl={staging?.url ?? null}
        live={live ? { url: live.url, sameAsStaging: live.designId === staging?.designId } : null}
        messages={rows.reverse().map(view)}
      />
    </>
  );
}
