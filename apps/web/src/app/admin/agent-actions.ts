"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { agentSessions, and, db, designComments, designs, eq, inArray, isNull, projects, siteEnvironments, sites, writeAudit } from "@acfb/db";
import type { ProjectStatus } from "@acfb/shared";
import { getAccessibleProject, requireAdmin, requireStaff } from "@/lib/session";
import { signalWorkflow, startWorkflow, transitionProject } from "@/lib/temporal";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const AGENT_STATUSES: ProjectStatus[] = ["qa", "qa_failed", "ready_for_launch", "live"];
const ACTIVE = ["planning", "working", "awaiting_approval"] as const;

export async function startAgent(projectId: string, request: string): Promise<Result<{ sessionId: string }>> {
  try {
    const u = await requireAdmin();
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    if (!AGENT_STATUSES.includes(p.status)) return { ok: false, error: "The AI agent works on built sites (QA, ready for launch, or live)." };
    if (p.status === "qa") return { ok: false, error: "QA is running. Wait for it to finish, then try again." };
    const text = z.string().trim().min(5, "Describe the change in a few words").max(4000).parse(request);

    const site = await db.query.sites.findFirst({ where: eq(sites.projectId, p.id) });
    const env = site ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) }) : undefined;
    if (!env?.designId) return { ok: false, error: "The site has not been built yet." };
    if (env.currentStep) return { ok: false, error: `The site is busy (${env.currentStep}).` };
    const active = await db.query.agentSessions.findFirst({ where: and(eq(agentSessions.environmentId, env.id), inArray(agentSessions.status, [...ACTIVE])) });
    if (active) return { ok: false, error: "Finish (approve or discard) the current AI change first." };

    const [s] = await db.insert(agentSessions).values({ projectId: p.id, environmentId: env.id, requestedBy: u.id, request: text }).returning();
    await startWorkflow("agentWorkflow", `agent-${s!.id}`, { sessionId: s!.id });
    revalidatePath(`/admin/projects/${p.id}/agent`);
    return { ok: true, sessionId: s!.id };
  } catch (e) {
    return { ok: false, error: e instanceof z.ZodError ? e.issues[0]!.message : (e as Error).message };
  }
}

export async function decideAgent(projectId: string, sessionId: string, decision: "approve" | "discard", opts: { recheck?: boolean } = {}): Promise<Result> {
  try {
    const u = await requireAdmin();
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    const s = await db.query.agentSessions.findFirst({ where: and(eq(agentSessions.id, sessionId), eq(agentSessions.projectId, p.id)) });
    if (!s || s.status !== "awaiting_approval") return { ok: false, error: "This change is not waiting for a decision." };
    await signalWorkflow(`agent-${s.id}`, "agentDecision", { decision, actorId: u.id });
    // An approved change on a QA-passed site gets re-checked automatically.
    if (decision === "approve" && opts.recheck !== false && (p.status === "ready_for_launch" || p.status === "qa_failed")) {
      // The finalize step runs right after the signal; QA reads the deployed site, which already has the change.
      await transitionProject(p.id, { to: "qa", actorType: "user", actorId: u.id, actorRole: u.role, reason: "Re-check after AI edit" });
    }
    revalidatePath(`/admin/projects/${p.id}/agent`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const DESIGN_CHAT: ProjectStatus[] = ["design_internal_review", "design_revision"];

/**
 * AI chat: one message = one change, applied straight away.
 * - Design stage: edits the current design → new version (Undo puts the previous one back).
 * - Built site: edits staging (snapshot first). A change still waiting is kept first (no QA
 *   re-run yet; "Keep" on the last change re-checks), then the new message starts.
 */
export async function sendChatMessage(projectId: string, message: string): Promise<Result<{ sessionId: string }>> {
  try {
    const u = await requireStaff();
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    const text = z.string().trim().min(3, "Write a bit more").max(4000, "That's too long — keep it under 4,000 characters").parse(message);

    if (DESIGN_CHAT.includes(p.status) || p.status === "design_client_review" || p.status === "design_generating") {
      if (p.status === "design_client_review") return { ok: false, error: "The client is reviewing this version. Click “Request changes” in the design preview first (Admins can do it for the client), then chat." };
      if (p.status === "design_generating") return { ok: false, error: "A design version is being generated. Wait for it to finish." };
      const busy = await db.query.agentSessions.findFirst({ where: and(eq(agentSessions.projectId, p.id), inArray(agentSessions.status, ["planning", "working"])) });
      if (busy) return { ok: false, error: "The AI is still working on your last message." };
      const [s] = await db.insert(agentSessions).values({ projectId: p.id, environmentId: null, requestedBy: u.id, request: text.slice(0, 4000) }).returning();
      await startWorkflow("agentDesignWorkflow", `agent-${s!.id}`, { sessionId: s!.id });
      revalidatePath(`/admin/projects/${p.id}/agent`);
      return { ok: true, sessionId: s!.id };
    }

    if (!AGENT_STATUSES.includes(p.status)) return { ok: false, error: "The AI chat works once a design exists (internal review or revision) or on a built site." };
    // A change still waiting: sending a new message keeps it.
    const waiting = await db.query.agentSessions.findFirst({ where: and(eq(agentSessions.projectId, p.id), eq(agentSessions.status, "awaiting_approval")) });
    if (waiting) {
      const r = await decideAgent(p.id, waiting.id, "approve", { recheck: false });
      if (!r.ok) return r;
      for (let i = 0; i < 30; i++) {
        const now = await db.query.agentSessions.findFirst({ where: eq(agentSessions.id, waiting.id), columns: { status: true } });
        if (now?.status !== "awaiting_approval") break;
        await new Promise((res) => setTimeout(res, 500));
      }
    }
    return startAgent(p.id, text);
  } catch (e) {
    return { ok: false, error: e instanceof z.ZodError ? e.issues[0]!.message : (e as Error).message };
  }
}

/** Design stage: undo the last AI chat change (the previous design version becomes current again). */
export async function undoDesignChat(projectId: string, sessionId: string): Promise<Result> {
  try {
    const u = await requireStaff();
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    const s = await db.query.agentSessions.findFirst({ where: and(eq(agentSessions.id, sessionId), eq(agentSessions.projectId, p.id)) });
    if (!s || s.environmentId || s.status !== "applied" || !s.resultDesignId || !s.baseDesignId) return { ok: false, error: "This change can't be undone here." };
    if (p.currentDesignId !== s.resultDesignId) return { ok: false, error: "A newer version exists — undo the later changes first." };
    if (!DESIGN_CHAT.includes(p.status)) return { ok: false, error: "The design can only be changed in internal review or revision." };
    await db.transaction(async (tx) => {
      await tx.update(designs).set({ status: "ready" }).where(eq(designs.id, s.baseDesignId!));
      await tx.update(designs).set({ status: "superseded" }).where(eq(designs.id, s.resultDesignId!));
      await tx.update(projects).set({ currentDesignId: s.baseDesignId }).where(eq(projects.id, p.id));
      await tx
        .update(designComments)
        .set({ designId: s.baseDesignId! })
        .where(and(eq(designComments.designId, s.resultDesignId!), isNull(designComments.resolvedAt), isNull(designComments.deletedAt)));
      await tx.update(agentSessions).set({ status: "discarded", decidedBy: u.id, decidedAt: new Date() }).where(eq(agentSessions.id, s.id));
      await writeAudit(tx, {
        organizationId: p.organizationId,
        actorType: "user",
        actorId: u.id,
        action: "design.chat_undone",
        entityType: "project",
        entityId: p.id,
        after: { sessionId: s.id, designId: s.baseDesignId },
      });
    });
    revalidatePath(`/admin/projects/${p.id}/agent`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
