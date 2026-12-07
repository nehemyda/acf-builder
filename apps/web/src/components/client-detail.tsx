import Link from "next/link";
import { ExternalLink, Mail, Phone, UserRound } from "lucide-react";
import {
  approvals,
  auditLogs,
  clients,
  db,
  formSubmissions,
  memberships,
  projects,
  siteEnvironments,
  sites,
  user,
  and,
  desc,
  eq,
  inArray,
  or,
  sql,
} from "@acfb/db";
import { projectUsage } from "@acfb/db/usage";
import { INDUSTRY_OPTIONS } from "@acfb/industries";
import { ClientSteps } from "@/components/client-steps";
import { describeAudit } from "@/components/history";
import { Badge, Card, StatusBadge } from "@/components/ui";
import { DONE, staffNext } from "@/lib/next-step";
import { timeAgo } from "@/lib/utils";

/**
 * Everything about one client (business) of an agency. Runs under the caller's RLS context:
 * the agency's own session, or an explicit withDbContext for the Platform view.
 */
export async function loadClientDetail(organizationId: string, clientId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
  const [client] = await db
    .select()
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.organizationId, organizationId)))
    .limit(1);
  if (!client) return null;

  const ps = await db
    .select()
    .from(projects)
    .where(and(eq(projects.clientId, clientId), eq(projects.organizationId, organizationId)))
    .orderBy(desc(projects.updatedAt));
  const ids = ps.map((p) => p.id);
  const none = Promise.resolve([]);

  const [envs, forms, decisions, logins, activity, usage] = await Promise.all([
    ids.length
      ? db
          .select({ projectId: sites.projectId, name: siteEnvironments.name, url: siteEnvironments.url, lastBuiltAt: siteEnvironments.lastBuiltAt })
          .from(siteEnvironments)
          .innerJoin(sites, eq(sites.id, siteEnvironments.siteId))
          .where(inArray(sites.projectId, ids))
      : none,
    ids.length
      ? db
          .select({ projectId: formSubmissions.projectId, completeness: formSubmissions.completeness, submittedAt: formSubmissions.submittedAt, version: formSubmissions.version })
          .from(formSubmissions)
          .where(inArray(formSubmissions.projectId, ids))
          .orderBy(desc(formSubmissions.version))
      : none,
    ids.length
      ? db
          .select({ a: approvals, byName: user.name, projectName: projects.name })
          .from(approvals)
          .innerJoin(projects, eq(projects.id, approvals.projectId))
          .leftJoin(user, eq(user.id, approvals.byUserId))
          .where(inArray(approvals.projectId, ids))
          .orderBy(desc(approvals.createdAt))
          .limit(10)
      : none,
    db
      .select({ id: user.id, name: user.name, email: user.email, since: memberships.createdAt })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.clientId, clientId))),
    db
      .select({ a: auditLogs, actorName: user.name, projectName: projects.name })
      .from(auditLogs)
      .leftJoin(user, eq(user.id, auditLogs.actorId))
      .leftJoin(projects, and(eq(auditLogs.entityType, "project"), sql`${projects.id}::text = ${auditLogs.entityId}`))
      .where(
        and(
          eq(auditLogs.organizationId, organizationId),
          or(
            and(eq(auditLogs.entityType, "client"), eq(auditLogs.entityId, clientId)),
            ids.length ? and(eq(auditLogs.entityType, "project"), inArray(auditLogs.entityId, ids)) : undefined,
          ),
        ),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(15),
    Promise.all(ids.map((id) => projectUsage({ projectId: id }))).then((r) => r.flat()),
  ]);

  return { client, projects: ps, envs, forms, decisions, logins, activity, usage };
}

export type ClientDetail = NonNullable<Awaited<ReturnType<typeof loadClientDetail>>>;

const usd = (n: number) => `$${n.toFixed(2)}`;
const industryLabel = (v: string | null) => INDUSTRY_OPTIONS.find((o) => o.value === v)?.label ?? v ?? "—";
const DECISION: Record<string, { label: string; tone: "success" | "warning" | "danger" }> = {
  approved: { label: "Approved", tone: "success" },
  changes_requested: { label: "Changes requested", tone: "warning" },
  rejected: { label: "Rejected", tone: "danger" },
};
const KIND: Record<string, string> = {
  cc_form: "CC form",
  design_page: "Design page",
  design_full: "Design",
  launch: "Launch",
  agent_change: "AI edit",
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

/**
 * The detail view. `projectHref` links each website to its project page (agency view);
 * the Platform view passes none (read-only, no agency tools).
 */
export function ClientDetailView({ d, projectHref, showContact = true }: { d: ClientDetail; projectHref?: (id: string) => string; showContact?: boolean }) {
  const { client: c } = d;
  const live = d.projects.filter((p) => p.status === "live").length;
  const active = d.projects.filter((p) => !DONE.includes(p.status)).length;
  const cost = d.usage.reduce((s, u) => s + u.total.cost, 0);
  const urlOf = (id: string, env: string) => d.envs.find((e) => e.projectId === id && e.name === env)?.url;
  const formOf = (id: string) => d.forms.find((f) => f.projectId === id);
  const costOf = (id: string) => d.usage.find((u) => u.projectId === id)?.total.cost ?? 0;
  const yourTurn = d.projects.filter((p) => staffNext(p.status).who === "client").length;
  const needsYou = d.projects.filter((p) => staffNext(p.status).who === "agency").length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Websites" value={String(d.projects.length)} hint={`${active} in progress`} />
        <Stat label="Live" value={String(live)} />
        <Stat label="Waiting on you" value={String(needsYou)} hint={`${yourTurn} waiting on the client`} />
        <Stat label="AI cost" value={usd(cost)} hint="all websites, estimate" />
        <Stat label="Client since" value={c.createdAt.toLocaleDateString("en-US", { month: "short", year: "numeric" })} hint={timeAgo(c.createdAt)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-0">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">Websites</div>
            {d.projects.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">No websites yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {d.projects.map((p) => {
                  const liveUrl = urlOf(p.id, "live");
                  const stagingUrl = urlOf(p.id, "staging");
                  const form = formOf(p.id);
                  const next = staffNext(p.status);
                  return (
                    <li key={p.id} className="space-y-3 px-4 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          {projectHref ? (
                            <Link href={projectHref(p.id)} className="font-medium hover:text-primary hover:underline">
                              {p.name}
                            </Link>
                          ) : (
                            <span className="font-medium">{p.name}</span>
                          )}
                          <div className="text-xs text-muted">
                            {industryLabel(p.industry)} · started {timeAgo(p.createdAt)} · updated {timeAgo(p.updatedAt)}
                          </div>
                        </div>
                        <StatusBadge status={p.status} />
                      </div>
                      <ClientSteps status={p.status} />
                      <div className="grid gap-x-6 gap-y-1 text-xs text-muted sm:grid-cols-2">
                        <div>
                          Next: <span className="text-foreground">{next.text}</span>
                        </div>
                        <div>
                          CC form:{" "}
                          <span className="text-foreground">
                            {form ? (form.submittedAt ? `submitted ${timeAgo(form.submittedAt)}` : `draft, ${form.completeness}% done`) : "not started"}
                          </span>
                        </div>
                        <div>
                          Design rounds: <span className="text-foreground">{p.revisionRound} of {p.revisionLimit} revisions used</span>
                        </div>
                        <div>
                          AI cost: <span className="text-foreground">{usd(costOf(p.id))}</span>
                        </div>
                      </div>
                      {(liveUrl || stagingUrl) && (
                        <div className="flex flex-wrap gap-3 text-xs">
                          {liveUrl && (
                            <a href={liveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                              <ExternalLink size={12} /> Live site
                            </a>
                          )}
                          {stagingUrl && (
                            <a href={stagingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                              <ExternalLink size={12} /> Staging
                            </a>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="p-0">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">Recent activity</div>
            {d.activity.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">Nothing yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {d.activity.map(({ a, actorName, projectName }) => (
                  <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="truncate">{describeAudit(a.action, a.after, a.meta)}</div>
                      <div className="truncate text-xs text-muted">
                        {projectName ?? c.businessName} · {a.actorType === "system" ? "System" : a.actorType === "ai_agent" ? "AI agent" : actorName ?? "Guest"}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-muted">{timeAgo(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="space-y-2 p-4 text-sm">
            <div className="font-semibold">Contact</div>
            <div>{c.contactName ?? "—"}</div>
            {showContact && c.contactEmail && (
              <a href={`mailto:${c.contactEmail}`} className="flex items-center gap-1.5 text-muted hover:text-primary">
                <Mail size={13} /> {c.contactEmail}
              </a>
            )}
            {showContact && c.contactPhone && (
              <a href={`tel:${c.contactPhone}`} className="flex items-center gap-1.5 text-muted hover:text-primary">
                <Phone size={13} /> {c.contactPhone}
              </a>
            )}
          </Card>

          <Card className="space-y-2 p-4 text-sm">
            <div className="font-semibold">Portal logins</div>
            {d.logins.length === 0 ? (
              <p className="text-muted">No one from this client can sign in yet.</p>
            ) : (
              <ul className="space-y-2">
                {d.logins.map((l) => (
                  <li key={l.id} className="flex items-start gap-2">
                    <UserRound size={14} className="mt-0.5 shrink-0 text-muted" />
                    <div className="min-w-0">
                      <div className="truncate">{l.name}</div>
                      <div className="truncate text-xs text-muted">
                        {showContact ? `${l.email} · ` : ""}added {timeAgo(l.since)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-2 p-4 text-sm">
            <div className="font-semibold">Approvals &amp; decisions</div>
            {d.decisions.length === 0 ? (
              <p className="text-muted">No decisions yet.</p>
            ) : (
              <ul className="space-y-3">
                {d.decisions.map(({ a, byName, projectName }) => {
                  const dec = DECISION[a.decision];
                  return (
                    <li key={a.id}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={dec?.tone ?? "neutral"}>{dec?.label ?? a.decision}</Badge>
                        <span className="text-xs text-muted">
                          {KIND[a.kind] ?? a.kind}
                          {a.pageSlug ? ` · ${a.pageSlug}` : ""}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted">
                        {projectName} · {byName ?? a.guestName ?? "Guest"} · {timeAgo(a.createdAt)}
                      </div>
                      {a.note && <div className="mt-1 rounded-md bg-background px-2 py-1 text-xs">“{a.note}”</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
