import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { db, formSubmissions, projects, and, desc, eq } from "@acfb/db";
import { getIndustry } from "@acfb/industries";
import { Button, Card, Input, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { requireClient } from "@/lib/session";
import { timeAgo } from "@/lib/utils";
import { createProject } from "./actions";

export const metadata = { title: "My websites" };

const NEXT_STEP: Record<string, string> = {
  draft: "Finish your content form and submit it.",
  submitted: "Our team will review your content soon.",
  in_review: "Our team is reviewing your content.",
  changes_requested: "We need a few updates from you.",
  approved: "Approved! Your design is next.",
  rejected: "This project could not proceed.",
};

export default async function PortalHome() {
  const u = await requireClient();
  const rows = await db
    .select({ p: projects, completeness: formSubmissions.completeness })
    .from(projects)
    .leftJoin(formSubmissions, and(eq(formSubmissions.projectId, projects.id), eq(formSubmissions.isDraft, true)))
    .where(and(eq(projects.organizationId, u.organizationId), eq(projects.clientId, u.clientId)))
    .orderBy(desc(projects.updatedAt));

  return (
    <>
      <PageHeader title={`Welcome, ${u.name}`} subtitle="Track your website projects and fill in your content." />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {rows.map(({ p, completeness }) => (
          <Link key={p.id} href={`/portal/projects/${p.id}`}>
            <Card className="flex h-full flex-col gap-4 p-5 transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-xs text-muted">{getIndustry(p.industry)?.label ?? "Industry not chosen yet"}</div>
                </div>
                <StatusBadge status={p.status} />
              </div>
              <p className="text-sm text-muted">{NEXT_STEP[p.status] ?? "In progress."}</p>
              {(p.status === "draft" || p.status === "changes_requested") && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted">
                    <span>Form completeness</span>
                    <span>{completeness ?? 0}%</span>
                  </div>
                  <ProgressBar value={completeness ?? 0} />
                </div>
              )}
              <div className="mt-auto flex items-center justify-between text-xs text-muted">
                <span>Updated {timeAgo(p.updatedAt)}</span>
                <ArrowRight size={14} />
              </div>
            </Card>
          </Link>
        ))}

        <Card className="border-dashed p-5">
          <form action={createProject} className="flex h-full flex-col gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <Plus size={18} /> Start a new website
            </div>
            <p className="text-sm text-muted">Give it a name — usually your business name.</p>
            <Input name="name" placeholder="e.g. Bright Smile Dental" required minLength={2} maxLength={80} />
            <Button type="submit" className="mt-auto">
              Start content form
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
