import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Clock } from "lucide-react";
import type { Answers } from "@acfb/industries";
import { STATUS_LABELS } from "@acfb/shared";
import { AnswersView } from "@/components/cc-form/answers-view";
import { CCFormWizard } from "@/components/cc-form/wizard";
import { DesignCard } from "@/components/design-card";
import { ProjectHistory } from "@/components/history";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { ClientSteps } from "@/components/client-steps";
import { EDITABLE_STATUSES, getDraft, getLatestSubmission } from "@/lib/forms";
import { getAccessibleProject, requireClient } from "@/lib/session";

const MESSAGE: Partial<Record<string, string>> = {
  submitted: "Thanks! Your content was submitted. Our team will review it shortly — we'll email you.",
  in_review: "Our team is reviewing your content now.",
  approved: "Your content is approved. We are designing your website now.",
  rejected: "This project could not proceed. See the note in the history for details.",
  on_hold: "This project is on hold. Contact your project manager for details.",
  cancelled: "This project was cancelled.",
};

export default async function PortalProject({ params }: PageProps<"/portal/projects/[id]">) {
  const u = await requireClient();
  const { id } = await params;
  const p = await getAccessibleProject(u, id);
  if (!p) notFound();

  const editable = (EDITABLE_STATUSES as readonly string[]).includes(p.status);
  const draft = await getDraft(p.id);

  return (
    <>
      <Link href="/portal" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ChevronLeft size={14} /> My websites
      </Link>
      <PageHeader title={p.name} subtitle={editable ? "Website content form — your answers save automatically." : `Status: ${STATUS_LABELS[p.status]}`} actions={<StatusBadge status={p.status} />} />
      <Card className="mb-6 p-4">
        <ClientSteps status={p.status} />
      </Card>

      {editable && draft ? (
        <CCFormWizard projectId={p.id} initialAnswers={draft.data as Answers} reviewNotes={p.status === "changes_requested" ? draft.reviewNotes : []} />
      ) : (
        <SubmittedView project={p} />
      )}
    </>
  );
}

async function SubmittedView({ project }: { project: NonNullable<Awaited<ReturnType<typeof getAccessibleProject>>> }) {
  const sub = await getLatestSubmission(project.id);
  const msg = MESSAGE[project.status];
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        {msg && (
          <Card className="flex items-start gap-3 border-primary/20 bg-primary-soft p-4 text-sm">
            <Clock size={18} className="mt-0.5 shrink-0 text-primary" />
            <p>{msg}</p>
          </Card>
        )}
        {sub ? <AnswersView answers={sub.data as Answers} /> : <p className="text-sm text-muted">No submission yet.</p>}
      </div>
      <div className="space-y-4">
        <DesignCard project={project} audience="client" />
        <Card className="h-fit p-5">
          <h3 className="mb-4 font-semibold">History</h3>
          <ProjectHistory projectId={project.id} organizationId={project.organizationId} />
        </Card>
      </div>
    </div>
  );
}
