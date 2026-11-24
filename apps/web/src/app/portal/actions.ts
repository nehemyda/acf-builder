"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, formSubmissions, projects, writeAudit, and, eq, max } from "@acfb/db";
import { buildFormTemplate, canSubmit, computeCompleteness, type Answers } from "@acfb/industries";
import { checkTransition } from "@acfb/shared";
import { getAccessibleProject, requireClient, requireUser } from "@/lib/session";
import { startProjectWorkflow, transitionProject } from "@/lib/temporal";
import { EDITABLE_STATUSES, getDraft } from "@/lib/forms";

export async function createProject(formData: FormData) {
  const u = await requireClient();
  const name = z.string().trim().min(2).max(80).parse(formData.get("name"));

  const [p] = await db
    .insert(projects)
    .values({ organizationId: u.organizationId, clientId: u.clientId, name, status: "draft" })
    .returning();
  if (!p) throw new Error("Could not create project");

  await db.insert(formSubmissions).values({
    projectId: p.id,
    version: 0,
    templateVersion: "base@1",
    data: { "business.name": name },
    isDraft: true,
  });
  await writeAudit(db, {
    organizationId: u.organizationId,
    actorType: "user",
    actorId: u.id,
    action: "project.created",
    entityType: "project",
    entityId: p.id,
    after: { name },
  });
  await startProjectWorkflow(p.id);
  redirect(`/portal/projects/${p.id}`);
}

const answersSchema = z.record(z.string(), z.unknown());

/** Autosave. Allowed for the project's client, or staff, while the form is editable. */
export async function saveDraft(projectId: string, answers: Answers): Promise<{ ok: true; completeness: number } | { ok: false; error: string }> {
  const u = await requireUser();
  const p = await getAccessibleProject(u, projectId);
  if (!p) return { ok: false, error: "Project not found" };
  if (!(EDITABLE_STATUSES as readonly string[]).includes(p.status)) return { ok: false, error: "This form is locked while it is being reviewed." };

  const data = answersSchema.parse(answers) as Answers;
  const industry = typeof data["business.industry"] === "string" ? (data["business.industry"] as string) : null;
  const template = buildFormTemplate(industry);
  const { score } = computeCompleteness(template, data);

  const draft = await getDraft(projectId);
  if (!draft) return { ok: false, error: "Draft missing" };
  await db
    .update(formSubmissions)
    .set({ data, completeness: score, templateVersion: template.version })
    .where(eq(formSubmissions.id, draft.id));
  if (industry !== p.industry) {
    await db.update(projects).set({ industry }).where(eq(projects.id, projectId));
  }
  return { ok: true, completeness: score };
}

/** Freezes the draft as a new immutable version, then moves the project to "submitted". */
export async function submitForm(projectId: string): Promise<{ ok: false; error: string } | void> {
  const u = await requireUser();
  const p = await getAccessibleProject(u, projectId);
  if (!p) return { ok: false, error: "Project not found" };

  const transitionErr = checkTransition(p.status, { to: "submitted", actorType: "user", actorId: u.id, actorRole: u.role });
  if (transitionErr) return { ok: false, error: transitionErr };

  const draft = await getDraft(projectId);
  if (!draft) return { ok: false, error: "Draft missing" };
  const data = draft.data as Answers;
  const industry = data["business.industry"];
  if (typeof industry !== "string" || !industry) return { ok: false, error: "Choose your industry first." };
  const template = buildFormTemplate(industry);
  const result = computeCompleteness(template, data);
  const { score } = result;
  if (!canSubmit(result)) {
    return { ok: false, error: `Please fill in: ${result.missingRequired.map((m) => m.label).join(", ")}.` };
  }

  const [{ v } = { v: 0 }] = await db
    .select({ v: max(formSubmissions.version) })
    .from(formSubmissions)
    .where(and(eq(formSubmissions.projectId, projectId), eq(formSubmissions.isDraft, false)));
  const version = (v ?? 0) + 1;

  await db.insert(formSubmissions).values({
    projectId,
    version,
    templateVersion: template.version,
    data,
    completeness: score,
    isDraft: false,
    submittedBy: u.id,
    submittedAt: new Date(),
  });
  await db.update(formSubmissions).set({ reviewNotes: [] }).where(eq(formSubmissions.id, draft.id));

  try {
    await transitionProject(projectId, {
      to: "submitted",
      actorType: "user",
      actorId: u.id,
      actorRole: u.role,
      meta: { submissionVersion: version, completeness: score },
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  revalidatePath(`/portal/projects/${projectId}`);
  revalidatePath("/portal");
}
