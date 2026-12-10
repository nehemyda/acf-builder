import Link from "next/link";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Pencil } from "lucide-react";
import { buildFormTemplate, computeCompleteness, getIndustry, type Answers } from "@acfb/industries";
import { isAdmin, type ProjectStatus } from "@acfb/shared";
import { AnswersView } from "@/components/cc-form/answers-view";
import { DesignCard } from "@/components/design-card";
import { SiteCard } from "@/components/site-card";
import { ProjectHistory } from "@/components/history";
import { UsageCard } from "@/components/usage-card";
import { ProjectApprovalToggle } from "@/components/approval-toggle";
import { ProjectDesignSpeed } from "@/components/design-speed";
import { stageTimes } from "@/lib/eta";
import { isDesignSpeed } from "@acfb/db/settings";
import { agencySettings } from "@acfb/db/settings";
import { Card, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { getDraft, getLatestSubmission } from "@/lib/forms";
import { ClientCard } from "@/components/client-card";
import { CopyId } from "@/components/copy-id";
import { requireStaff } from "@/lib/session";
import { loadWebsite } from "@/lib/website";
import { ProjectActions, ReviewWorkspace } from "./review";
import { ApplyContentChanges } from "@/components/apply-content";
import { pendingContentChanges, SITE_STAGE } from "@/lib/content-changes";

/** Past the design approval: the client-approval switch no longer does anything, so it's hidden. */
const SITE_BUILT: ProjectStatus[] = ["provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "launching", "live"];

export default async function AdminProject({ params, searchParams }: PageProps<"/admin/projects/[id]">) {
  const u = await requireStaff();
  const { id } = await params;
  const { p, client, trail, path } = await loadWebsite(u, id, await searchParams);

  const sub = await getLatestSubmission(p.id);
  const draft = await getDraft(p.id);
  // Show the submitted version when there is one; otherwise the client's live draft.
  const shown = (sub ?? draft)?.data as Answers | undefined;
  const industry = typeof shown?.["business.industry"] === "string" ? (shown["business.industry"] as string) : null;
  const completeness = shown ? computeCompleteness(buildFormTemplate(industry), shown) : null;
  const canReview = isAdmin(u.role) && p.status === "in_review";
  const agency = await agencySettings(p.organizationId);
  const pending = sub ? await pendingContentChanges(p) : { target: null, changes: [] };
  const applyBlocked =
    pending.target === "site"
      ? !SITE_STAGE.includes(p.status)
        ? "The site is being built or checked — apply the changes when it's done."
        : !isAdmin(u.role)
          ? "An Admin can apply these to the site."
          : null
      : p.status === "design_client_review"
        ? "The client is reviewing this design. Apply the changes after their review."
        : p.status === "design_generating"
          ? "A design is being generated — apply the changes when it's ready."
          : null;

  return (
    <>
      <Breadcrumbs items={trail()} />
      <PageHeader
        title={p.name}
        subtitle={
          <>
            {client.businessName} <span className="font-mono text-xs">({client.agId})</span> · <CopyId id={p.orderId} label="Order" /> ·{" "}
            {getIndustry(p.industry)?.label ?? "No industry yet"}
            {sub && <> · Submission v{sub.version}</>}
          </>
        }
        actions={<StatusBadge status={p.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          {!shown ? (
            <Card className="p-6 text-sm text-muted">The client hasn&apos;t started the form yet.</Card>
          ) : canReview ? (
            <ReviewWorkspace projectId={p.id} answers={shown} />
          ) : (
            <>
              {!sub && <Card className="mb-4 p-3 text-sm text-muted">Live draft — the client is still filling this in.</Card>}
              {pending.target && pending.changes.length > 0 && (
                <ApplyContentChanges projectId={p.id} target={pending.target} changes={pending.changes} blocked={applyBlocked} />
              )}
              {sub && !["draft", "changes_requested"].includes(p.status) && (
                <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
                  <span className="text-muted">Client content (submission v{sub.version}). Fix typos, add details or swap photos any time.</span>
                  <Link href={path("content")} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-medium text-white hover:bg-primary/90">
                    <Pencil size={14} /> Edit content
                  </Link>
                </div>
              )}
              <AnswersView answers={shown} />
            </>
          )}
        </div>

        {/* Sticky side panel scrolls on its own, so lower cards (usage, history) stay reachable beside a long form. */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:pb-2">
          <ClientCard client={client} orderId={p.orderId} canEdit={isAdmin(u.role)} settingsHref={path("settings")} />
          <ProjectActions projectId={p.id} status={p.status} role={u.role} />
          {!SITE_BUILT.includes(p.status) && (
            <>
              <ProjectApprovalToggle projectId={p.id} value={p.requireClientApproval} agencyDefault={agency.requireClientApproval} canEdit={isAdmin(u.role)} />
              <ProjectDesignSpeed
                projectId={p.id}
                value={isDesignSpeed(p.designSpeed) ? p.designSpeed : null}
                agencyDefault={agency.designSpeed}
                times={await stageTimes(p.organizationId)}
                canEdit={isAdmin(u.role)}
                locked={p.status === "design_generating"}
              />
            </>
          )}
          <SiteCard project={p} role={u.role} />
          <DesignCard project={p} audience="staff" />
          <UsageCard projectId={p.id} />

          {completeness && (
            <Card className="p-5">
              <div className="mb-2 flex justify-between text-sm">
                <span className="font-medium">Completeness</span>
                <span className="font-semibold">{completeness.score}%</span>
              </div>
              <ProgressBar value={completeness.score} />
              {completeness.missingRequired.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs font-medium text-muted">Missing required</div>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {completeness.missingRequired.map((m) => (
                      <li key={m.fieldId}>{m.label}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="mt-4 text-xs text-muted">An AI summary of weak or missing content arrives in Phase 2 (needs Gemini).</p>
            </Card>
          )}

          <Card className="p-5">
            <h3 className="mb-4 font-semibold">History</h3>
            <ProjectHistory projectId={p.id} organizationId={p.organizationId} />
          </Card>
        </div>
      </div>
    </>
  );
}
