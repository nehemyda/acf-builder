import Link from "next/link";
import { AlertTriangle, ArrowRight, Clock, Loader2, UserRound } from "lucide-react";
import { auditLogs, clients, db, opsIncidents, projects, user, and, count, desc, eq, gte, inArray, sql } from "@acfb/db";
import { projectUsage } from "@acfb/db/usage";
import { isAdmin, PIPELINE_COLUMNS, type ProjectStatus } from "@acfb/shared";
import { describeAudit } from "@/components/history";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { buildTotal, minutes, stageTimes } from "@/lib/eta";
import { clientPath } from "@/lib/ids";
import { requireStaff } from "@/lib/session";
import { timeAgo } from "@/lib/utils";
import { DONE, NEEDS_YOU, WAITING_CLIENT, WORKING } from "@/lib/next-step";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

function Stat({ label, value, hint, href }: { label: string; value: string; hint?: string; href?: string }) {
  const body = (
    <Card className="h-full p-4 transition-shadow hover:shadow-sm">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

type Item = { id: string; orderId: string; name: string; status: ProjectStatus; updatedAt: Date; clientName: string; agId: string };

function ProjectList({ items, label, empty, icon, pid }: { items: Item[]; label: (s: ProjectStatus) => string; empty: string; icon: React.ReactNode; pid: string }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((p) => (
        <li key={p.id}>
          <Link href={clientPath(pid, p.agId)} className="flex items-center gap-3 py-2.5 hover:bg-background">
            <span className="shrink-0 text-muted">{icon}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{p.name}</div>
              <div className="truncate text-xs text-muted">
                {p.clientName} · {label(p.status)}
              </div>
            </div>
            <span className="shrink-0 text-right text-xs text-muted">
              <StatusBadge status={p.status} />
              <div className="mt-1">{timeAgo(p.updatedAt)}</div>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Dashboard() {
  const u = await requireStaff();
  const org = u.organizationId;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const pick = (statuses: ProjectStatus[], limit = 8) =>
    db
      .select({ id: projects.id, orderId: projects.orderId, name: projects.name, status: projects.status, updatedAt: projects.updatedAt, clientName: clients.businessName, agId: clients.agId })
      .from(projects)
      .innerJoin(clients, eq(clients.id, projects.clientId))
      .where(and(eq(projects.organizationId, org), inArray(projects.status, statuses)))
      .orderBy(projects.updatedAt)
      .limit(limit);

  const [byStatus, needsYou, waitingClient, working, builtThisMonth, recent, openIncidents, usage, times] = await Promise.all([
    db.select({ status: projects.status, n: count() }).from(projects).where(eq(projects.organizationId, org)).groupBy(projects.status),
    pick(Object.keys(NEEDS_YOU) as ProjectStatus[]),
    pick(Object.keys(WAITING_CLIENT) as ProjectStatus[]),
    pick(WORKING, 6),
    db
      .select({ n: sql<number>`count(distinct ${auditLogs.entityId})::int` })
      .from(auditLogs)
      .where(and(eq(auditLogs.organizationId, org), eq(auditLogs.action, "project.status_changed"), gte(auditLogs.createdAt, monthStart), sql`${auditLogs.after}->>'status' = 'ready_for_launch'`)),
    db
      .select({ a: auditLogs, actorName: user.name, projectName: projects.name })
      .from(auditLogs)
      .leftJoin(user, eq(user.id, auditLogs.actorId))
      .leftJoin(projects, and(eq(auditLogs.entityType, "project"), sql`${projects.id}::text = ${auditLogs.entityId}`))
      .where(eq(auditLogs.organizationId, org))
      .orderBy(desc(auditLogs.createdAt))
      .limit(8),
    isAdmin(u.role) ? db.select({ n: count() }).from(opsIncidents).where(and(eq(opsIncidents.organizationId, org), eq(opsIncidents.state, "open"))) : Promise.resolve([{ n: 0 }]),
    projectUsage({ organizationId: org }),
    stageTimes(org),
  ]);

  const n = (statuses: ProjectStatus[]) => byStatus.filter((r) => statuses.includes(r.status)).reduce((s, r) => s + r.n, 0);
  const total = byStatus.reduce((s, r) => s + r.n, 0);
  const active = total - n(DONE);
  const live = n(["live"]);
  const monthCost = usage.flatMap((p) => p.rows.filter((r) => r.at >= monthStart)).reduce((s, r) => s + r.cost, 0);
  const columns = PIPELINE_COLUMNS.map((c) => ({ ...c, n: n(c.statuses) }));
  const maxCol = Math.max(1, ...columns.map((c) => c.n));
  const month = now.toLocaleString("en-US", { month: "long" });

  return (
    <>
      <PageHeader
        title={`Hi, ${u.name.split(" ")[0]}`}
        subtitle={`${u.organizationName} · ${needsYou.length ? `${needsYou.length} project${needsYou.length === 1 ? "" : "s"} need${needsYou.length === 1 ? "s" : ""} you` : "nothing is waiting on you"}`}
        actions={
          <Link href="/admin/pipeline" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary/90">
            Open pipeline <ArrowRight size={14} />
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Active projects" value={String(active)} hint={`${total} in total`} href="/admin/pipeline" />
        <Stat label="Sites live" value={String(live)} />
        <Stat label={`Built in ${month}`} value={String(builtThisMonth[0]?.n ?? 0)} hint="reached ready for launch" />
        <Stat label={`AI cost in ${month}`} value={`$${monthCost.toFixed(2)}`} hint="Gemini estimate" href="/admin/usage" />
        <Stat
          label="Time per site"
          value={`~${minutes(times.design.best + buildTotal(times))}`}
          hint={`design ~${minutes(times.design.best)} (Best) + WordPress ~${minutes(buildTotal(times))}`}
        />
      </div>

      {isAdmin(u.role) && (openIncidents[0]?.n ?? 0) > 0 && (
        <Link href="/admin/ops" className="mb-6 flex items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm hover:bg-warning/15">
          <AlertTriangle size={16} className="shrink-0 text-warning" />
          <span className="flex-1">
            <strong className="font-medium">{openIncidents[0]!.n} open incident{openIncidents[0]!.n === 1 ? "" : "s"}</strong> — the ops agent explained what went wrong and how to fix it.
          </span>
          <ArrowRight size={14} className="text-muted" />
        </Link>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Card className="p-5">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="font-semibold">Waiting on you</h2>
              <Badge tone={needsYou.length ? "warning" : "success"}>{needsYou.length}</Badge>
            </div>
            <p className="mb-2 text-xs text-muted">Oldest first.</p>
            <ProjectList pid={u.organizationPid} items={needsYou} label={(s) => NEEDS_YOU[s] ?? ""} empty="Nothing needs you right now." icon={<AlertTriangle size={15} />} />
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-2 font-semibold">Waiting on clients</h2>
              <ProjectList pid={u.organizationPid} items={waitingClient} label={(s) => WAITING_CLIENT[s] ?? ""} empty="No client has anything to do." icon={<UserRound size={15} />} />
            </Card>
            <Card className="p-5">
              <h2 className="mb-2 font-semibold">Being worked on</h2>
              <ProjectList pid={u.organizationPid} items={working} label={() => "AI / WordPress working"} empty="Nothing running." icon={<Loader2 size={15} />} />
            </Card>
          </div>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Projects by stage</h2>
            <ul className="space-y-2.5">
              {columns.map((c) => (
                <li key={c.key}>
                  <Link href={`/admin/pipeline?view=list&stage=${c.key}`} className="group block">
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="group-hover:text-primary">{c.title}</span>
                      <span className="tabular-nums text-muted">{c.n}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-background">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(c.n / maxCol) * 100}%` }} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Recent activity</h2>
              <Link href="/admin/activity" className="text-xs text-primary hover:underline">
                All
              </Link>
            </div>
            <ul className="space-y-3">
              {recent.map(({ a, actorName, projectName }) => (
                <li key={a.id} className="flex gap-2 text-sm">
                  <Clock size={13} className="mt-1 shrink-0 text-muted" />
                  <div className="min-w-0">
                    <div className="leading-snug">{describeAudit(a.action, a.after, a.meta)}</div>
                    <div className="truncate text-xs text-muted">
                      {a.actorType === "user" ? actorName ?? "Someone" : a.actorType === "system" ? "System" : "AI agent"}
                      {projectName ? ` · ${projectName}` : ""} · {timeAgo(a.createdAt)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
