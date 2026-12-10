"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, eq, organizations, projects, writeAudit } from "@acfb/db";
import { DESIGN_SPEEDS, isDesignSpeed, readSettings, type DesignSpeed } from "@acfb/db/settings";
import { getAccessibleProject, requireAdmin } from "@/lib/session";

type Result = { ok: true } | { ok: false; error: string };

const projectInput = z.object({
  projectId: z.string().uuid(),
  /** "default" = follow the agency setting */
  value: z.enum(["on", "off", "default"]),
});

/** Per-project override: must the client approve the design before WordPress is built? */
export async function setProjectClientApproval(input: z.input<typeof projectInput>): Promise<Result> {
  try {
    const u = await requireAdmin();
    const { projectId, value } = projectInput.parse(input);
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    const next = value === "default" ? null : value === "on";
    if (next === p.requireClientApproval) return { ok: true };
    await db.transaction(async (tx) => {
      await tx.update(projects).set({ requireClientApproval: next }).where(eq(projects.id, p.id));
      await writeAudit(tx, {
        organizationId: p.organizationId,
        actorType: "user",
        actorId: u.id,
        action: "project.client_approval_changed",
        entityType: "project",
        entityId: p.id,
        before: { requireClientApproval: p.requireClientApproval },
        after: { requireClientApproval: next },
      });
    });
    revalidatePath(`/admin/projects/${p.id}`);
    revalidatePath(`/preview/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Agency default for every project that doesn't override it. */
export async function setAgencyClientApproval(required: boolean): Promise<Result> {
  try {
    const u = await requireAdmin();
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, u.organizationId) });
    if (!org) return { ok: false, error: "Agency not found" };
    const before = readSettings(org.settings);
    if (before.requireClientApproval === required) return { ok: true };
    await db.transaction(async (tx) => {
      await tx
        .update(organizations)
        .set({ settings: { ...org.settings, requireClientApproval: required } })
        .where(eq(organizations.id, org.id));
      await writeAudit(tx, {
        organizationId: org.id,
        actorType: "user",
        actorId: u.id,
        action: "agency.settings_changed",
        entityType: "organization",
        entityId: org.id,
        before: { requireClientApproval: before.requireClientApproval },
        after: { requireClientApproval: required },
      });
    });
    revalidatePath("/admin/settings");
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const intakeInput = z.object({
  enabled: z.boolean(),
  mode: z.enum(["manual", "auto"]),
  minCompleteness: z.number().int().min(50).max(100),
  notifyOnStart: z.boolean(),
});

/** Public CC form (/start/<agency>): open or closed, and what happens to new submissions. */
export async function setIntakeSettings(input: z.input<typeof intakeInput>): Promise<Result> {
  try {
    const u = await requireAdmin();
    const v = intakeInput.parse(input);
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, u.organizationId) });
    if (!org) return { ok: false, error: "Agency not found" };
    const s = org.settings ?? {};
    const before = {
      publicIntake: s.publicIntake ?? true,
      intakeMode: s.intakeMode ?? "manual",
      intakeMinCompleteness: s.intakeMinCompleteness ?? 80,
      intakeNotifyOnStart: s.intakeNotifyOnStart ?? true,
    };
    const after = { publicIntake: v.enabled, intakeMode: v.mode, intakeMinCompleteness: v.minCompleteness, intakeNotifyOnStart: v.notifyOnStart };
    await db.transaction(async (tx) => {
      await tx.update(organizations).set({ settings: { ...s, ...after } }).where(eq(organizations.id, org.id));
      await writeAudit(tx, {
        organizationId: org.id,
        actorType: "user",
        actorId: u.id,
        action: "agency.settings_changed",
        entityType: "organization",
        entityId: org.id,
        before,
        after,
      });
    });
    revalidatePath(`/admin/partners/${org.pid}`, "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const speedInput = z.object({
  projectId: z.string().uuid(),
  /** "default" = follow the agency setting */
  value: z.enum([...DESIGN_SPEEDS, "default"]),
});

/** Per-project design speed (how much AI review the next design gets). */
export async function setProjectDesignSpeed(input: z.input<typeof speedInput>): Promise<Result> {
  try {
    const u = await requireAdmin();
    const { projectId, value } = speedInput.parse(input);
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    const next = value === "default" ? null : value;
    if (next === p.designSpeed) return { ok: true };
    await db.transaction(async (tx) => {
      await tx.update(projects).set({ designSpeed: next }).where(eq(projects.id, p.id));
      await writeAudit(tx, {
        organizationId: p.organizationId,
        actorType: "user",
        actorId: u.id,
        action: "project.design_speed_changed",
        entityType: "project",
        entityId: p.id,
        before: { designSpeed: p.designSpeed },
        after: { designSpeed: next },
      });
    });
    revalidatePath(`/admin/projects/${p.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Agency default design speed for projects without their own choice. */
export async function setAgencyDesignSpeed(speed: DesignSpeed): Promise<Result> {
  try {
    const u = await requireAdmin();
    if (!isDesignSpeed(speed)) return { ok: false, error: "Unknown design speed" };
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, u.organizationId) });
    if (!org) return { ok: false, error: "Agency not found" };
    const before = readSettings(org.settings);
    if (before.designSpeed === speed) return { ok: true };
    await db.transaction(async (tx) => {
      await tx
        .update(organizations)
        .set({ settings: { ...org.settings, designSpeed: speed } })
        .where(eq(organizations.id, org.id));
      await writeAudit(tx, {
        organizationId: org.id,
        actorType: "user",
        actorId: u.id,
        action: "agency.settings_changed",
        entityType: "organization",
        entityId: org.id,
        before: { designSpeed: before.designSpeed },
        after: { designSpeed: speed },
      });
    });
    revalidatePath("/admin/settings");
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
