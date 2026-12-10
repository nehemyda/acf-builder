/**
 * Dev helper: copies a project's client, latest submission and current design into a new project
 * at "Design — internal review" (no AI generation). Its project workflow starts on the first
 * status change from the app (it resumes from the DB status). For trying the AI chat.
 * Usage: tsx --env-file=../../.env scripts/chat-test-copy.mts <sourceProjectId> "<new name>"
 */
import { db, designs, eq, formSubmissions, and, desc, projects, writeAudit } from "@acfb/db";

const [src, name] = process.argv.slice(2);
if (!src || !name) throw new Error("usage: chat-test-copy.mts <sourceProjectId> <name>");
const p = await db.query.projects.findFirst({ where: eq(projects.id, src) });
if (!p?.currentDesignId) throw new Error("source project has no design");
const d = await db.query.designs.findFirst({ where: eq(designs.id, p.currentDesignId) });
const sub = await db.query.formSubmissions.findFirst({ where: and(eq(formSubmissions.projectId, src), eq(formSubmissions.isDraft, false)), orderBy: desc(formSubmissions.version) });
const [np] = await db.insert(projects).values({ organizationId: p.organizationId, clientId: p.clientId, name, industry: p.industry, status: "design_internal_review", revisionLimit: p.revisionLimit }).returning();
for (const isDraft of [true, false]) {
  await db.insert(formSubmissions).values({ projectId: np!.id, version: isDraft ? 0 : 1, templateVersion: sub!.templateVersion, data: sub!.data, completeness: sub!.completeness, isDraft, submittedAt: isDraft ? null : new Date(Date.now() - 60_000) });
}
const [nd] = await db.insert(designs).values({ projectId: np!.id, version: 1, spec: d!.spec, source: d!.source, status: "ready", issues: [] }).returning();
await db.update(projects).set({ currentDesignId: nd!.id }).where(eq(projects.id, np!.id));
await writeAudit(db, { organizationId: p.organizationId, actorType: "system", actorId: null, action: "project.created", entityType: "project", entityId: np!.id, after: { name, copiedFrom: src } });
console.log(np!.id);
process.exit(0);
