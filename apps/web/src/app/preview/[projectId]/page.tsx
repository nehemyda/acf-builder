import { notFound, redirect } from "next/navigation";
import { and, approvals, db, designComments, designs, desc, eq, user } from "@acfb/db";
import { isStaff, type ProjectStatus } from "@acfb/shared";
import { getAccessibleProject, requireUser } from "@/lib/session";
import { PreviewShell, type PreviewComment } from "./shell";

export const metadata = { title: "Design preview" };

const CLIENT_VISIBLE: ProjectStatus[] = ["design_client_review", "design_revision", "design_approved", "provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "live"];

export default async function PreviewPage({ params, searchParams }: PageProps<"/preview/[projectId]">) {
  const u = await requireUser();
  const { projectId } = await params;
  const sp = await searchParams;
  const p = await getAccessibleProject(u, projectId);
  if (!p) notFound();
  const staff = isStaff(u.role);
  if (!staff && !CLIENT_VISIBLE.includes(p.status)) redirect(`/portal/projects/${p.id}`);

  const versions = await db
    .select({ id: designs.id, version: designs.version, status: designs.status, source: designs.source, createdAt: designs.createdAt, error: designs.error })
    .from(designs)
    .where(eq(designs.projectId, p.id))
    .orderBy(desc(designs.version));

  // Staff may look at older versions (?v=); clients always see the current one.
  const requested = staff && typeof sp.v === "string" ? sp.v : null;
  const designId = requested ?? p.currentDesignId;
  const d = designId ? await db.query.designs.findFirst({ where: and(eq(designs.id, designId), eq(designs.projectId, p.id)) }) : undefined;

  const comments: PreviewComment[] = d
    ? (
        await db
          .select({ c: designComments, author: user.name })
          .from(designComments)
          .innerJoin(user, eq(user.id, designComments.authorId))
          .where(eq(designComments.designId, d.id))
          .orderBy(designComments.createdAt)
      ).map(({ c, author }) => ({
        id: c.id,
        pageSlug: c.pageSlug,
        sectionId: c.sectionId,
        anchor: c.anchor,
        body: c.body,
        author,
        createdAt: c.createdAt.toISOString(),
        resolved: Boolean(c.resolvedAt),
      }))
    : [];

  const pageApprovals = d
    ? (await db.query.approvals.findMany({ where: and(eq(approvals.targetId, d.id), eq(approvals.kind, "design_page")) })).map((a) => a.pageSlug!).filter(Boolean)
    : [];

  return (
    <PreviewShell
      project={{
        id: p.id,
        name: p.name,
        status: p.status,
        revisionRound: p.revisionRound,
        revisionLimit: p.revisionLimit,
        // No design yet (e.g. first generation failed) counts as "current" so actions like Retry show.
        isCurrent: !d || d.id === p.currentDesignId,
      }}
      viewer={{ role: u.role, name: u.name }}
      design={
        d?.spec
          ? {
              id: d.id,
              version: d.version,
              source: d.source,
              status: d.status,
              pages: d.spec.pages.map((pg) => ({ slug: pg.slug, title: pg.title })),
              issues: d.issues,
              selfReview: d.selfReview,
              aiUsage: d.aiUsage,
              hasScreenshots: Boolean(d.screenshots),
            }
          : null
      }
      versions={versions.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() }))}
      comments={comments}
      approvedPages={pageApprovals}
    />
  );
}
