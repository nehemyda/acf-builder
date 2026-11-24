import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { agentActions, agentSessions, db, desc, eq, inArray, user } from "@acfb/db";
import { isAdmin } from "@acfb/shared";
import { PageHeader, StatusBadge } from "@/components/ui";
import { getAccessibleProject, requireStaff } from "@/lib/session";
import { AgentWorkspace, type SessionView } from "./workspace";

export const metadata = { title: "AI agent" };

export default async function AgentPage({ params, searchParams }: PageProps<"/admin/projects/[id]/agent">) {
  const u = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const p = await getAccessibleProject(u, id);
  if (!p) notFound();

  const rows = await db
    .select({ s: agentSessions, by: user.name })
    .from(agentSessions)
    .leftJoin(user, eq(user.id, agentSessions.requestedBy))
    .where(eq(agentSessions.projectId, p.id))
    .orderBy(desc(agentSessions.createdAt))
    .limit(20);
  const selected = (typeof sp.s === "string" && rows.find((r) => r.s.id === sp.s)) || rows[0];
  const actions = selected
    ? await db.select().from(agentActions).where(inArray(agentActions.sessionId, [selected.s.id])).orderBy(agentActions.seq)
    : [];
  const file = (key?: string) => (key ? `/api/projects/${p.id}/files?key=${encodeURIComponent(key)}` : undefined);

  const view = (r: (typeof rows)[number]): SessionView => ({
    id: r.s.id,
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
  });

  return (
    <>
      <Link href={`/admin/projects/${p.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ChevronLeft size={14} /> {p.name}
      </Link>
      <PageHeader title="AI agent" subtitle="Describe a change in plain language. The agent edits the staging site; you approve or discard." actions={<StatusBadge status={p.status} />} />
      <AgentWorkspace
        projectId={p.id}
        canEdit={isAdmin(u.role)}
        projectStatus={p.status}
        sessions={rows.map((r) => ({ id: r.s.id, request: r.s.request, status: r.s.status, createdAt: r.s.createdAt.toISOString() }))}
        selected={selected ? view(selected) : null}
        actions={actions.map((a) => ({ seq: a.seq, tool: a.tool, ok: a.ok, ms: a.durationMs, output: JSON.stringify(a.output).slice(0, 200) }))}
      />
    </>
  );
}
