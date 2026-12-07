/**
 * Agency settings + per-project overrides that change what the pipeline does.
 * Used by the web app (buttons, toggles) AND re-checked by the worker when it writes a status,
 * so the UI can never skip a step the settings require.
 */
import { eq } from "drizzle-orm";
import { db } from "./index";
import { organizations, projects } from "./schema";

/**
 * Design speed: how much AI review a generated design gets before it's shown.
 *  - fast: generate only (no visual review);
 *  - standard: one critique → revise → judge round, smaller budget;
 *  - best: up to two rounds, full budget (REVIEW_BUDGET_USD).
 */
export const DESIGN_SPEEDS = ["fast", "standard", "best"] as const;
export type DesignSpeed = (typeof DESIGN_SPEEDS)[number];
export const isDesignSpeed = (v: unknown): v is DesignSpeed => typeof v === "string" && (DESIGN_SPEEDS as readonly string[]).includes(v);

export interface AgencySettings {
  /** Default for new and existing projects: must the client approve the design before WordPress is built? */
  requireClientApproval: boolean;
  /** Default design speed for projects without their own choice. */
  designSpeed: DesignSpeed;
}

export const DEFAULT_SETTINGS: AgencySettings = { requireClientApproval: true, designSpeed: "best" };

export function readSettings(raw: Record<string, unknown> | null | undefined): AgencySettings {
  return {
    requireClientApproval: typeof raw?.requireClientApproval === "boolean" ? raw.requireClientApproval : DEFAULT_SETTINGS.requireClientApproval,
    designSpeed: isDesignSpeed(raw?.designSpeed) ? raw.designSpeed : DEFAULT_SETTINGS.designSpeed,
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

/** Effective design speed: the project's own choice, else the agency default. */
export async function designSpeedFor(projectId: string): Promise<{ speed: DesignSpeed; source: "project" | "agency" }> {
  const p = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!p) throw new Error("Project not found");
  if (isDesignSpeed(p.designSpeed)) return { speed: p.designSpeed, source: "project" };
  return { speed: (await agencySettings(p.organizationId)).designSpeed, source: "agency" };
}
