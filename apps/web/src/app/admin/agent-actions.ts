"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { agentSessions, and, db, eq, inArray, siteEnvironments, sites } from "@acfb/db";
import type { ProjectStatus } from "@acfb/shared";
import { getAccessibleProject, requireAdmin } from "@/lib/session";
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
    const text = z.string().trim().min(5, "Describe the change in a few words").max(1000).parse(request);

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

export async function decideAgent(projectId: string, sessionId: string, decision: "approve" | "discard"): Promise<Result> {
  try {
    const u = await requireAdmin();
    const p = await getAccessibleProject(u, projectId);
    if (!p) return { ok: false, error: "Project not found" };
    const s = await db.query.agentSessions.findFirst({ where: and(eq(agentSessions.id, sessionId), eq(agentSessions.projectId, p.id)) });
    if (!s || s.status !== "awaiting_approval") return { ok: false, error: "This change is not waiting for a decision." };
    await signalWorkflow(`agent-${s.id}`, "agentDecision", { decision, actorId: u.id });
    // An approved change on a QA-passed site gets re-checked automatically.
    if (decision === "approve" && (p.status === "ready_for_launch" || p.status === "qa_failed")) {
      // The finalize step runs right after the signal; QA reads the deployed site, which already has the change.
      await transitionProject(p.id, { to: "qa", actorType: "user", actorId: u.id, actorRole: u.role, reason: "Re-check after AI edit" });
    }
    revalidatePath(`/admin/projects/${p.id}/agent`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
