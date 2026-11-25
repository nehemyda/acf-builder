import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import type { Answers } from "@acfb/industries";
import { CCFormWizard } from "@/components/cc-form/wizard";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { getDraft, getLatestSubmission } from "@/lib/forms";
import { getAccessibleProject, requireStaff } from "@/lib/session";

export const metadata = { title: "Edit content" };

/** Staff: edit the client's CC form content after submission (saves a new submission version). */
export default async function EditContent({ params }: PageProps<"/admin/projects/[id]/content">) {
  const u = await requireStaff();
  const { id } = await params;
  const p = await getAccessibleProject(u, id);
  if (!p) notFound();
  const sub = await getLatestSubmission(p.id);
  const clientEditing = p.status === "draft" || p.status === "changes_requested";
  const answers = (sub ?? (await getDraft(p.id)))?.data as Answers | undefined;

  return (
    <>
      <Link href={`/admin/projects/${p.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ChevronLeft size={14} /> {p.name}
      </Link>
      <PageHeader
        title="Edit content"
        subtitle={sub ? `Editing submission v${sub.version} — saving creates v${sub.version + 1}. Earlier versions are kept.` : "The client hasn't submitted yet."}
        actions={<StatusBadge status={p.status} />}
      />
      {clientEditing || !answers ? (
        <Card className="p-6 text-sm text-muted">The client is still filling in the form, so it can&apos;t be edited here yet. Edit it after they submit.</Card>
      ) : (
        <CCFormWizard projectId={p.id} initialAnswers={answers} reviewNotes={[]} mode="staff" />
      )}
    </>
  );
}
