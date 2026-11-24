import "server-only";
import { db, formSubmissions, and, desc, eq } from "@acfb/db";

/** The project's mutable draft (version 0). */
export async function getDraft(projectId: string) {
  return db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, projectId), eq(formSubmissions.isDraft, true)),
  });
}

/** Latest immutable submitted version, if any. */
export async function getLatestSubmission(projectId: string) {
  return db.query.formSubmissions.findFirst({
    where: and(eq(formSubmissions.projectId, projectId), eq(formSubmissions.isDraft, false)),
    orderBy: desc(formSubmissions.version),
  });
}

export const EDITABLE_STATUSES = ["draft", "changes_requested"] as const;
