"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, eq, opsIncidents, writeAudit } from "@acfb/db";
import { requireAdmin } from "@/lib/session";

const input = z.object({ incidentId: z.string().uuid(), state: z.enum(["open", "resolved", "ignored"]) });

/** Admin marks an incident resolved / ignored (or reopens it). */
export async function setIncidentState(raw: z.input<typeof input>): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const u = await requireAdmin();
    const { incidentId, state } = input.parse(raw);
    const inc = await db.query.opsIncidents.findFirst({ where: eq(opsIncidents.id, incidentId) });
    if (!inc) return { ok: false, error: "Incident not found" };
    if (inc.state === state) return { ok: true };
    await db.transaction(async (tx) => {
      await tx
        .update(opsIncidents)
        .set({ state, resolvedBy: state === "open" ? null : u.id, resolvedAt: state === "open" ? null : new Date() })
        .where(eq(opsIncidents.id, inc.id));
      await writeAudit(tx, {
        organizationId: inc.organizationId,
        actorType: "user",
        actorId: u.id,
        action: "ops.incident_state_changed",
        entityType: "ops_incident",
        entityId: inc.id,
        before: { state: inc.state },
        after: { state },
      });
    });
    revalidatePath("/admin/ops");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
