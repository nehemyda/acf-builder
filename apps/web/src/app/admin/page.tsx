import Link from "next/link";
import { clients, db, formSubmissions, projects, and, desc, eq } from "@acfb/db";
import { getIndustry } from "@acfb/industries";
import { PIPELINE_COLUMNS } from "@acfb/shared";
import { Card, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Pipeline" };

export default async function Pipeline() {
  const u = await requireStaff();
  const rows = await db
    .select({ p: projects, clientName: clients.businessName, completeness: formSubmissions.completeness })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .leftJoin(formSubmissions, and(eq(formSubmissions.projectId, projects.id), eq(formSubmissions.isDraft, true)))
    .where(eq(projects.organizationId, u.organizationId))
    .orderBy(desc(projects.updatedAt));

  const toReview = rows.filter((r) => r.p.status === "submitted").length;

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle={toReview > 0 ? `${toReview} CC form${toReview > 1 ? "s" : ""} waiting for review` : "Every project, by stage."}
      />
      <div className="-mx-4 overflow-x-auto px-4 pb-4">
        <div className="flex min-w-max gap-4">
          {PIPELINE_COLUMNS.map((col) => {
            const items = rows.filter((r) => col.statuses.includes(r.p.status));
            return (
              <div key={col.key} className="w-72 shrink-0">
                <div className="mb-3 flex items-center justify-between px-1 text-sm font-medium">
                  <span>{col.title}</span>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-xs text-muted border border-border">{items.length}</span>
                </div>
                <div className="space-y-3 rounded-xl bg-border/40 p-2 min-h-32">
                  {items.map(({ p, clientName, completeness }) => (
                    <Link key={p.id} href={`/admin/projects/${p.id}`} className="block">
                      <Card className="space-y-3 p-3 transition-shadow hover:shadow-md">
                        <div>
                          <div className="text-sm font-semibold leading-snug">{p.name}</div>
                          <div className="text-xs text-muted">
                            {clientName} · {getIndustry(p.industry)?.label ?? "No industry"}
                          </div>
                        </div>
                        <StatusBadge status={p.status} />
                        {(p.status === "draft" || p.status === "changes_requested") && <ProgressBar value={completeness ?? 0} />}
                        <div className="text-xs text-muted">Updated {timeAgo(p.updatedAt)}</div>
                      </Card>
                    </Link>
                  ))}
                  {items.length === 0 && <div className="py-8 text-center text-xs text-muted">Empty</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
