"use server";

import { revalidatePath } from "next/cache";
import { isAdmin, isStaff } from "@acfb/shared";
import { startAgent } from "@/app/admin/agent-actions";
import { DESIGN_STAGE, pendingContentChanges, SITE_STAGE } from "@/lib/content-changes";
import { getAccessibleProject, requireStaff } from "@/lib/session";
import { transitionProject } from "@/lib/temporal";

type Result = { ok: true; redirect?: string } | { ok: false; error: string };

/**
 * Puts staff content edits on the design or site:
 * - design stage → a content update of the current design (AI edits text in place, keeps the look);
 * - built site → the AI agent gets the list of changes (snapshot first, applied only after approval).
 */
export async function applyContentChanges(projectId: string): Promise<Result> {
  try {
    const u = await requireStaff();
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    const { target, changes } = await pendingContentChanges(p);
    if (!changes.length) return { ok: false, error: "There are no content changes to apply." };

    if (target === "design") {
      if (!DESIGN_STAGE.includes(p.status)) return { ok: false, error: "Wait until the design is ready, then apply the changes." };
      if (p.status === "design_client_review") return { ok: false, error: "The client is reviewing this design. Apply the changes after their review (or when they request changes)." };
      if (!isStaff(u.role)) return { ok: false, error: "Agency team only." };
      await transitionProject(p.id, {
        to: "design_generating",
        actorType: "user",
        actorId: u.id,
        actorRole: u.role,
        reason: `Apply ${changes.length} content change(s)`,
        meta: { mode: "content", fields: changes.map((c) => c.label) },
      });
      revalidatePath(`/admin/projects/${p.id}`);
      return { ok: true, redirect: `/preview/${p.id}` };
    }

    if (!SITE_STAGE.includes(p.status)) return { ok: false, error: "The site is being built or checked. Apply the changes when it's done." };
    if (!isAdmin(u.role)) return { ok: false, error: "Only Admins can change a built site." };
    const lines = changes
      .filter((c) => c.fieldId !== "business.industry")
      .map((c) => `- ${c.label}: "${c.before.slice(0, 120)}" → "${c.after.slice(0, 160)}"`);
    let request = `The client's content was edited. Update the site wherever it shows these values (keep the design):\n`;
    for (const l of lines) if (request.length + l.length + 1 <= 990) request += `${l}\n`;
    const r = await startAgent(p.id, request.trim());
    if (!r.ok) return r;
    return { ok: true, redirect: `/admin/projects/${p.id}/agent` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
