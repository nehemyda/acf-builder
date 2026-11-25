/**
 * Agency settings + per-project overrides that change what the pipeline does.
 * Used by the web app (buttons, toggles) AND re-checked by the worker when it writes a status,
 * so the UI can never skip a step the settings require.
 */
import { eq } from "drizzle-orm";
import { db } from "./index";
import { organizations, projects } from "./schema";

export interface AgencySettings {
  /** Default for new and existing projects: must the client approve the design before WordPress is built? */
  requireClientApproval: boolean;
}

export const DEFAULT_SETTINGS: AgencySettings = { requireClientApproval: true };

export function readSettings(raw: Record<string, unknown> | null | undefined): AgencySettings {
  return {
    requireClientApproval: typeof raw?.requireClientApproval === "boolean" ? raw.requireClientApproval : DEFAULT_SETTINGS.requireClientApproval,
  };
}

export async function agencySettings(organizationId: string): Promise<AgencySettings> {
  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, organizationId) });
  return readSettings(org?.settings);
}

/** Effective setting: the project's own choice, else the agency default (ON). */
export async function clientApprovalRequired(projectId: string): Promise<{ required: boolean; source: "project" | "agency" }> {
  const p = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!p) throw new Error("Project not found");
  if (typeof p.requireClientApproval === "boolean") return { required: p.requireClientApproval, source: "project" };
  return { required: (await agencySettings(p.organizationId)).requireClientApproval, source: "agency" };
}
