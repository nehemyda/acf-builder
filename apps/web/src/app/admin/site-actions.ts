"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, db, eq, siteEnvironments, sites, snapshots, writeAudit } from "@acfb/db";
import { decryptSecret } from "@acfb/shared/secret";
import { getAccessibleProject, requireAdmin } from "@/lib/session";
import { startWorkflow } from "@/lib/temporal";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function siteFor(projectId: string) {
  const u = await requireAdmin();
  const p = await getAccessibleProject(u, projectId);
  if (!p) throw new Error("Project not found");
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, p.id) });
  if (!site) throw new Error("This project has no site yet");
  const env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) });
  if (!env) throw new Error("No staging environment");
  return { u, p, site, env };
}

/** Reveals the WP admin password (Admins only; every reveal is audited). */
export async function revealWpPassword(projectId: string): Promise<Result<{ password: string }>> {
  try {
    const { u, p, site } = await siteFor(projectId);
    await writeAudit(db, { organizationId: p.organizationId, actorType: "user", actorId: u.id, action: "site.credentials_viewed", entityType: "project", entityId: p.id });
    return { ok: true, password: decryptSecret(site.wpAdminPasswordEnc) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function takeManualSnapshot(projectId: string, note?: string): Promise<Result> {
  try {
    const { u, p, env } = await siteFor(projectId);
    if (env.currentStep) return { ok: false, error: `The site is busy (${env.currentStep}). Try again in a moment.` };
    await startWorkflow("snapshotSiteWorkflow", `snapshot-${env.id}-${randomUUID()}`, {
      projectId: p.id,
      envId: env.id,
      actorId: u.id,
      note: z.string().trim().max(200).optional().parse(note) || "Manual snapshot",
    });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function restoreSiteSnapshot(projectId: string, snapshotId: string): Promise<Result> {
  try {
    const { u, p, env } = await siteFor(projectId);
    if (env.currentStep) return { ok: false, error: `The site is busy (${env.currentStep}). Try again in a moment.` };
    const snap = await db.query.snapshots.findFirst({ where: and(eq(snapshots.id, snapshotId), eq(snapshots.environmentId, env.id)) });
    if (!snap) return { ok: false, error: "Snapshot not found" };
    await startWorkflow("restoreSiteWorkflow", `restore-${env.id}-${randomUUID()}`, { projectId: p.id, envId: env.id, snapshotId: snap.id, actorId: u.id });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
