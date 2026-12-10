import "server-only";
import { and, db, desc, designs, eq, formSubmissions, lte, siteEnvironments, sites } from "@acfb/db";
import { contentChanges, type Answers, type ContentChange } from "@acfb/industries";
import type { ProjectStatus } from "@acfb/shared";

export const DESIGN_STAGE: ProjectStatus[] = ["design_internal_review", "design_client_review", "design_revision"];
export const SITE_STAGE: ProjectStatus[] = ["qa_failed", "ready_for_launch", "live"];

/**
 * Content edits (CC form) not yet on the design / site: the newest submission when the design
 * in use was made vs the latest submission. On a built site the design in use is staging's.
 */
export async function pendingContentChanges(project: { id: string; status: ProjectStatus; currentDesignId: string | null }): Promise<{
  target: "design" | "site" | null;
  changes: ContentChange[];
}> {
  const siteStage = SITE_STAGE.includes(project.status) || ["provisioning", "building", "qa", "launching"].includes(project.status);
  let designId = project.currentDesignId;
  if (siteStage) {
    const site = await db.query.sites.findFirst({ where: eq(sites.projectId, project.id) });
    const env = site ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) }) : undefined;
    designId = env?.designId ?? designId;
  }
  if (!designId) return { target: null, changes: [] };
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId), columns: { createdAt: true } });
  if (!d) return { target: null, changes: [] };
  const latest = await db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, project.id), eq(formSubmissions.isDraft, false)),
    orderBy: desc(formSubmissions.version),
  });
  const base = await db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, project.id), eq(formSubmissions.isDraft, false), lte(formSubmissions.submittedAt, d.createdAt)),
    orderBy: desc(formSubmissions.version),
  });
  if (!latest || !base || latest.version === base.version) return { target: siteStage ? "site" : "design", changes: [] };
  return { target: siteStage ? "site" : "design", changes: contentChanges(base.data as Answers, latest.data as Answers) };
}
