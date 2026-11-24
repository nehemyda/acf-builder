import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronLeft, XCircle } from "lucide-react";
import { db, desc, eq, qaRuns, type QaCheck } from "@acfb/db";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { getAccessibleProject, requireStaff } from "@/lib/session";
import { timeAgo } from "@/lib/utils";
import { QaActions } from "./qa-actions";

export const metadata = { title: "QA report" };

const CATEGORY: Record<QaCheck["category"], string> = {
  visual: "Visual match with approved design",
  errors: "Errors",
  accessibility: "Accessibility (WCAG 2.1 AA)",
  performance: "Performance (Lighthouse, mobile)",
  seo: "SEO",
  links: "Links",
  forms: "Forms",
  content: "Content",
};
const ORDER: QaCheck["category"][] = ["visual", "errors", "forms", "links", "accessibility", "seo", "performance", "content"];

function Level({ level }: { level: QaCheck["level"] }) {
  if (level === "pass") return <CheckCircle2 size={16} className="shrink-0 text-success" />;
  if (level === "warning") return <AlertTriangle size={16} className="shrink-0 text-warning" />;
  return <XCircle size={16} className="shrink-0 text-danger" />;
}

export default async function QaPage({ params, searchParams }: PageProps<"/admin/projects/[id]/qa">) {
  const u = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const p = await getAccessibleProject(u, id);
  if (!p) notFound();
  const runs = await db.select().from(qaRuns).where(eq(qaRuns.projectId, p.id)).orderBy(desc(qaRuns.createdAt)).limit(10);
  const run = (typeof sp.run === "string" && runs.find((r) => r.id === sp.run)) || runs[0];
  const file = (key?: string) => (key ? `/api/projects/${p.id}/files?key=${encodeURIComponent(key)}` : undefined);

  return (
    <>
      <Link href={`/admin/projects/${p.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ChevronLeft size={14} /> {p.name}
      </Link>
      <PageHeader title="QA report" subtitle={run ? `Run ${timeAgo(run.createdAt)} · ${run.status}` : "No QA run yet"} actions={<StatusBadge status={p.status} />} />

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          {!run && <Card className="p-6 text-sm text-muted">QA runs automatically after every build.</Card>}
          {run?.status === "running" && <Card className="p-4 text-sm text-primary">Running… {run.currentStep}</Card>}
          {run?.status === "error" && <Card className="border-danger/30 bg-danger/5 p-4 text-sm text-danger">QA could not finish: {run.error}</Card>}
          {run &&
            ORDER.map((cat) => {
              const list = run.checks.filter((c) => c.category === cat);
              if (!list.length) return null;
              const fails = list.filter((c) => c.level === "fail").length;
              const warns = list.filter((c) => c.level === "warning").length;
              return (
                <Card key={cat} className="overflow-hidden">
                  <div className="flex items-center justify-between border-b border-border px-5 py-3">
                    <h3 className="font-semibold">{CATEGORY[cat]}</h3>
                    <div className="flex gap-2">
                      {fails > 0 && <Badge tone="danger">{fails} failed</Badge>}
                      {warns > 0 && <Badge tone="warning">{warns} warning{warns > 1 ? "s" : ""}</Badge>}
                      {!fails && !warns && <Badge tone="success">All passed</Badge>}
                    </div>
                  </div>
                  <ul className="divide-y divide-border">
                    {list.map((c) => (
                      <li key={c.id} className="flex gap-3 px-5 py-3 text-sm">
                        <Level level={c.level} />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">
                            {c.title}
                            {c.page && <span className="ml-2 font-normal text-muted">{c.page}</span>}
                          </div>
                          {c.detail && <div className="break-words text-muted">{c.detail}</div>}
                          {c.files && (
                            <div className="mt-1 flex gap-3 text-xs">
                              {c.files.site && (
                                <a className="text-primary hover:underline" href={file(c.files.site)} target="_blank" rel="noreferrer">
                                  Site screenshot
                                </a>
                              )}
                              {c.files.diff && (
                                <a className="text-primary hover:underline" href={file(c.files.diff)} target="_blank" rel="noreferrer">
                                  Difference image
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          {run?.summary && (
            <Card className="space-y-3 p-5">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-2xl font-semibold text-success">{run.summary.pass}</div>
                  <div className="text-xs text-muted">passed</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold text-warning">{run.summary.warning}</div>
                  <div className="text-xs text-muted">warnings</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold text-danger">{run.summary.fail}</div>
                  <div className="text-xs text-muted">failed</div>
                </div>
              </div>
              {run.summary.scores && (
                <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-sm">
                  {Object.entries(run.summary.scores).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="capitalize text-muted">{k.replace("-", " ")}</span>
                      <span className="font-semibold">{v}</span>
                    </div>
                  ))}
                  <p className="col-span-2 text-xs text-muted">Average Lighthouse scores. Staging SEO is lower because the site is intentionally “noindex”.</p>
                </div>
              )}
            </Card>
          )}
          <QaActions projectId={p.id} status={p.status} running={run?.status === "running"} />
          {runs.length > 1 && (
            <Card className="p-5">
              <h3 className="mb-2 font-semibold">Earlier runs</h3>
              <ul className="space-y-1 text-sm">
                {runs.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/projects/${p.id}/qa?run=${r.id}`} className={r.id === run?.id ? "font-medium text-primary" : "text-muted hover:text-foreground"}>
                      {timeAgo(r.createdAt)} — {r.status}
                      {r.summary ? ` (${r.summary.fail} failed, ${r.summary.warning} warnings)` : ""}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
