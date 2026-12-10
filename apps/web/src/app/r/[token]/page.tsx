import type { Metadata } from "next";
import { and, approvals, db, designs, eq, withDbContext } from "@acfb/db";
import { signPreviewToken } from "@acfb/shared/sign";
import { PreviewShell } from "@/app/preview/[projectId]/shell";
import { loadAppliedChanges, loadPreviewComments } from "@/lib/preview-data";
import { loadBuildProgress } from "@/lib/build-progress";
import { getGuest, LINK_VISIBLE, resolveReviewLink } from "@/lib/review-links";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Design review", robots: { index: false, follow: false } };

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <div className="max-w-md rounded-xl border border-border bg-surface p-8 text-center shadow-sm">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted">{body}</p>
      </div>
    </main>
  );
}

/** Public design review (no login): pins, comments, page approvals, approve / request changes. */
export default async function ReviewLinkPage({ params }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const r = await resolveReviewLink(token);
  if (!r.ok) {
    return r.reason === "expired" ? (
      <Notice title="This review link has expired" body="Ask your project manager for a new link." />
    ) : (
      <Notice title="This review link isn't valid" body="It may have been replaced or turned off. Ask your project manager for the current link." />
    );
  }
  const { link, project: p } = r;
  if (!LINK_VISIBLE.includes(p.status) || !p.currentDesignId) {
    return <Notice title={`${p.name} — design in progress`} body="The design isn't ready for review yet. You'll be able to see it here as soon as it is shared with you." />;
  }

  // No sign-in: the design shows right away; the name is asked on the first comment or decision.
  const guest = await getGuest(link.id);
  const currentDesignId = p.currentDesignId;

  // No session: read in the link's agency (Row Level Security) context.
  const data = await withDbContext({ orgId: link.organizationId }, async () => {
    const d = await db.query.designs.findFirst({ where: and(eq(designs.id, currentDesignId), eq(designs.projectId, p.id)) });
    if (!d?.spec) return null;
    const comments = await loadPreviewComments(d.id, { guest: guest ? { linkId: link.id, email: guest.email } : null }, p.revisionRound);
    const appliedChanges = await loadAppliedChanges(d.id);
    const pageApprovals = (await db.query.approvals.findMany({ where: and(eq(approvals.targetId, d.id), eq(approvals.kind, "design_page")) }))
      .map((a) => a.pageSlug!)
      .filter(Boolean);
    const progress = await loadBuildProgress(p.id, p.status);
    return { d, spec: d.spec, comments, pageApprovals, appliedChanges, progress };
  });
  if (!data) return <Notice title={p.name} body="The design isn't available right now. Please try again in a minute." />;
  const { d, comments, pageApprovals, appliedChanges } = data;

  return (
    <PreviewShell
      project={{ id: p.id, name: p.name, status: p.status, revisionRound: p.revisionRound, revisionLimit: p.revisionLimit, isCurrent: true }}
      viewer={{ role: "client", name: guest?.name ?? "Guest" }}
      guest={{ token, renderKey: signPreviewToken(p.id, 24 * 3600), name: guest?.name ?? null }}
      design={{
        id: d.id,
        version: d.version,
        source: d.source,
        status: d.status,
        pages: data.spec.pages.map((pg) => ({ slug: pg.slug, title: pg.title })),
        issues: [],
        selfReview: null,
        aiUsage: null,
        hasScreenshots: Boolean(d.screenshots),
      }}
      versions={[]}
      comments={comments}
      appliedChanges={appliedChanges}
      approvedPages={pageApprovals}
      progress={data.progress}
    />
  );
}
