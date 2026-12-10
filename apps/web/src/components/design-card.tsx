import Link from "next/link";
import { ArrowRight, Palette } from "lucide-react";
import { db, designs, eq } from "@acfb/db";
import type { ProjectStatus } from "@acfb/shared";
import { Card } from "@/components/ui";
import { DesignProgress } from "@/components/design-progress";
import { loadDesignProgress } from "@/lib/design-progress";

const DESIGN_STATES: ProjectStatus[] = [
  "design_generating", "design_failed", "design_internal_review", "design_client_review", "design_revision", "design_approved",
  "provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "live",
];

const CLIENT_TEXT: Partial<Record<ProjectStatus, string>> = {
  design_generating: "We're designing your site.",
  design_failed: "We're working on your design.",
  design_internal_review: "Our team is checking your design before sharing it.",
  design_client_review: "Your design is ready! Review each page, leave comments, and approve.",
  design_revision: "We're updating the design based on your comments.",
  design_approved: "You approved the design. We're building your site next.",
};

/** Design status + link to the preview, for the admin and client project pages. */
export async function DesignCard({ project, audience }: { project: { id: string; organizationId: string; status: ProjectStatus; currentDesignId: string | null; approvedDesignId: string | null; revisionRound: number; revisionLimit: number }; audience: "staff" | "client" }) {
  if (!DESIGN_STATES.includes(project.status) && !project.currentDesignId) return null;
  const d = project.currentDesignId ? await db.query.designs.findFirst({ where: eq(designs.id, project.currentDesignId), columns: { version: true, source: true } }) : undefined;
  const clientCanOpen = audience === "staff" || !["design_generating", "design_failed", "design_internal_review"].includes(project.status);

  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2 font-semibold">
        <Palette size={18} className="text-primary" /> Design
      </div>
      {project.status === "design_generating" && <DesignProgress info={await loadDesignProgress(project)} />}
      {audience === "client" ? (
        <p className="text-sm text-muted">{CLIENT_TEXT[project.status] ?? "In progress."}</p>
      ) : (
        <div className="text-sm text-muted">
          {d ? `Version ${d.version} (${d.source === "starter" ? "starter, no AI" : d.source.replace("_", " ")})` : "No version yet"}
          <br />
          Revision rounds used: {project.revisionRound} / {project.revisionLimit}
          {project.approvedDesignId && <><br />Approved version locked for build.</>}
        </div>
      )}
      {clientCanOpen && project.currentDesignId && (
        <Link href={`/preview/${project.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          Open design preview <ArrowRight size={14} />
        </Link>
      )}
      {audience === "staff" && project.currentDesignId && ["design_internal_review", "design_revision", "design_client_review"].includes(project.status) && (
        <Link href={`/admin/projects/${project.id}/agent`} className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-sm font-medium text-primary hover:bg-primary/15">
          ✨ Chat with AI to change the design
        </Link>
      )}
    </Card>
  );
}
