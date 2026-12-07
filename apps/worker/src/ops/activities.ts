/**
 * Ops agent activities (docs/09, Phase 1): explain incidents, write the daily digest.
 * Order of preference for an explanation: known cause (rule, $0) → same fingerprint explained
 * before (cached, $0) → Gemini Flash (within the daily budget) → a plain "unknown" note.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import {
  aiConfigured,
  explainIncident,
  knowledgeVersion,
  summarizeDigest,
  type AiUsageTotals,
  type DigestSummary,
} from "@acfb/ai";
import {
  and,
  auditLogs,
  db,
  desc,
  designs,
  eq,
  gte,
  inArray,
  lt,
  memberships,
  notifications,
  opsDigests,
  opsIncidents,
  organizations,
  projects,
  qaRuns,
  siteEnvironments,
  sites,
  sql,
  user,
  writeAudit,
  type AiUsage,
  type OpsExplanation,
  type QaCheck,
} from "@acfb/db";
import { designSpeedFor } from "@acfb/db/settings";
import { estimateCost } from "@acfb/db/usage";
import { addUsage } from "../design-activities";
import { fingerprintOf, KNOWN_CAUSES, matchKnownCause } from "./rules";
import type { TriageInput } from "./start";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
const BUDGET_USD_DAY = Number(process.env.OPS_BUDGET_USD_DAY ?? 2);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const OPS_DIR = path.join(ROOT, "data", "ops");

const mailer = nodemailer.createTransport({ host: process.env.SMTP_HOST ?? "localhost", port: Number(process.env.SMTP_PORT ?? 1025), secure: false });

/* ---------------- Budget ---------------- */

const costOf = (u: AiUsage | null | undefined) => (u ? estimateCost(u.model, u.inputTokens, u.outputTokens) : 0);

/** Ops-agent Gemini spend today (UTC), across all agencies: the cap is per platform. */
export async function opsSpentToday(): Promise<number> {
  const since = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const [a, b] = await Promise.all([
    db.select({ u: opsIncidents.aiUsage }).from(opsIncidents).where(gte(opsIncidents.createdAt, since)),
    db.select({ u: opsDigests.aiUsage }).from(opsDigests).where(gte(opsDigests.createdAt, since)),
  ]);
  return [...a, ...b].reduce((n, r) => n + costOf(r.u), 0);
}

async function canSpend(): Promise<boolean> {
  return aiConfigured() && (await opsSpentToday()) < BUDGET_USD_DAY;
}

/* ---------------- Notifications (Admins only) ---------------- */

async function admins(organizationId: string) {
  return db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.organizationId, organizationId), inArray(memberships.role, ["super_admin", "admin"])));
}

/* ---------------- Triage ---------------- */

/** Key of a failing QA check: the axe rule for accessibility, else category + title. */
function checkKey(c: QaCheck): string {
  if (c.category === "accessibility" && c.detail) return c.detail.split(" · ")[0]!.trim();
  if (c.category === "visual") return "visual-diff";
  return `${c.category}:${c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
}

const SEVERITY = { low: 0, medium: 1, high: 2 } as const;

/** Small evidence pack (no secrets, no full specs) + the texts the rules match against. */
async function evidenceFor(input: TriageInput, project: typeof projects.$inferSelect) {
  const ev: Record<string, unknown> = { kind: input.kind, project: project.name, industry: project.industry, error: input.error };
  const texts: string[] = input.error ? [input.error] : [];
  /** Failing QA checks grouped by key → their texts (title + detail). */
  const qaGroups = new Map<string, string[]>();

  const d = input.designId
    ? await db.query.designs.findFirst({ where: eq(designs.id, input.designId) })
    : await db.query.designs.findFirst({ where: eq(designs.projectId, project.id), orderBy: desc(designs.version) });
  if (d) {
    ev.design = {
      version: d.version,
      source: d.source,
      error: d.error,
      issues: d.issues.filter((i) => i.level === "error").slice(0, 8).concat(d.issues.filter((i) => i.level === "warning").slice(0, 6)),
      aiCalls: d.aiUsage?.calls ?? 0,
      reviewSkipped: d.selfReview?.skipped ?? null,
    };
    if (d.error) texts.push(d.error);
    texts.push(...d.issues.map((i) => i.message));
  }

  if (input.kind === "design" || input.kind === "fallback") {
    ev.designSpeed = (await designSpeedFor(project.id).catch(() => null))?.speed ?? null;
    ev.knowledgeVersion = knowledgeVersion();
  }

  if (input.kind === "build") {
    ev.step = input.meta.step ?? null;
    const site = await db.query.sites.findFirst({ where: eq(sites.projectId, project.id) });
    const env = site ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) }) : undefined;
    if (env) ev.site = { currentStep: env.currentStep, doneSteps: env.steps };
  }

  if (input.kind === "qa") {
    const runId = typeof input.meta.qaRunId === "string" ? input.meta.qaRunId : null;
    const run = runId
      ? await db.query.qaRuns.findFirst({ where: eq(qaRuns.id, runId) })
      : await db.query.qaRuns.findFirst({ where: eq(qaRuns.projectId, project.id), orderBy: desc(qaRuns.createdAt) });
    if (run) {
      const failed = run.checks.filter((c) => c.level === "fail");
      ev.qa = { summary: run.summary, failed: failed.slice(0, 15).map((c) => ({ key: checkKey(c), page: c.page, viewport: c.viewport, title: c.title, detail: c.detail?.slice(0, 200) })) };
      for (const c of failed) qaGroups.set(checkKey(c), [...(qaGroups.get(checkKey(c)) ?? []), `${c.title} ${c.detail ?? ""}`]);
      texts.push(...qaGroups.keys());
    }
  }
  if (input.kind === "fallback") texts.unshift("starter-fallback");
  return { ev, texts, qaGroups };
}

/** Explains one failure and stores it as an incident. Idempotent per trigger. */
export async function triageIncident(input: TriageInput & { notify?: boolean }): Promise<{ incidentId: string | null; source: string }> {
  const existing = await db.query.opsIncidents.findFirst({ where: eq(opsIncidents.triggerId, input.triggerId) });
  if (existing) return { incidentId: existing.id, source: existing.source };
  const project = await db.query.projects.findFirst({ where: eq(projects.id, input.projectId) });
  if (!project) return { incidentId: null, source: "none" };

  const { ev, texts, qaGroups } = await evidenceFor(input, project);
  const qaKeys = [...qaGroups.keys()].sort();
  let explanation: OpsExplanation | null = null;
  let fingerprint: string;
  let source = "rule";
  let usage: AiUsageTotals | null = null;

  if (input.kind === "qa" && qaKeys.length) {
    // QA: every failing check must have a known cause to skip the AI; their explanations are merged.
    const rules = qaKeys.map((k) => matchKnownCause("qa", [k, ...(qaGroups.get(k) ?? [])]));
    fingerprint = `qa:${qaKeys.join("+")}`;
    if (rules.every(Boolean)) {
      const rs = [...new Map(rules.map((r) => [r!.id, r!])).values()];
      fingerprint = `qa:${rs.map((r) => r.id).sort().join("+")}`;
      explanation = {
        cause: rs.map((r) => r.explain.cause).join(" "),
        component: rs[0]!.explain.component,
        fix: rs.map((r) => r.explain.fix).join(" "),
        retry: rs.every((r) => r.explain.retry),
        severity: rs.reduce((s, r) => (SEVERITY[r.explain.severity] > SEVERITY[s] ? r.explain.severity : s), "low" as OpsExplanation["severity"]),
      };
    }
  } else {
    const known = matchKnownCause(input.kind, texts);
    fingerprint = known ? `${input.kind}:${known.id}` : fingerprintOf(input.kind, texts);
    if (known) explanation = known.explain;
  }

  if (!explanation) {
    // Same problem explained before in this agency → reuse it (AI text may name the business, so never across agencies).
    const before = await db.query.opsIncidents.findFirst({
      where: and(eq(opsIncidents.organizationId, project.organizationId), eq(opsIncidents.fingerprint, fingerprint), eq(opsIncidents.source, "ai")),
      orderBy: desc(opsIncidents.createdAt),
    });
    if (before?.explanation) {
      explanation = before.explanation;
      source = "cached";
    } else if (await canSpend()) {
      try {
        const r = await explainIncident(ev);
        explanation = r.explanation;
        usage = r.usage;
        source = "ai";
      } catch (e) {
        console.warn("[ops] AI explanation failed:", (e as Error).message);
      }
    }
  }
  if (!explanation) {
    source = "none";
    explanation = {
      cause: input.error ? `Failed with: ${input.error.slice(0, 160)}` : "Failed without an error message.",
      component: "unknown",
      fix: "Open the project and its History for details; Retry once, and report it if it fails again.",
      retry: true,
      severity: "medium",
    };
  }

  const title = `${{ design: "Design failed", build: "Build failed", qa: "QA failed", fallback: "Starter design used" }[input.kind]}: ${project.name}`;
  const [row] = await db
    .insert(opsIncidents)
    .values({
      organizationId: project.organizationId,
      projectId: project.id,
      designId: input.designId,
      triggerId: input.triggerId,
      kind: input.kind,
      fingerprint,
      title,
      evidence: ev,
      explanation,
      source,
      aiUsage: usage ? addUsage(null, "ops-triage", usage) : null,
    })
    .onConflictDoNothing({ target: opsIncidents.triggerId })
    .returning();
  if (!row) return { incidentId: null, source };

  await writeAudit(db, {
    organizationId: project.organizationId,
    actorType: "ai_agent",
    actorId: null,
    action: "ops.incident_created",
    entityType: "ops_incident",
    entityId: row.id,
    after: { kind: input.kind, fingerprint, source },
    meta: { projectId: project.id },
  });
  // Backfills (old failures) are stored quietly.
  const recipients = input.notify === false ? [] : await admins(project.organizationId);
  if (recipients.length) {
    await db.insert(notifications).values(
      recipients.map((r) => ({ userId: r.id, type: "ops.incident", title, body: explanation!.cause, link: `/admin/ops#${row.id}` })),
    );
  }
  return { incidentId: row.id, source };
}

/* ---------------- Daily digest ---------------- */

interface DayStats {
  designsReady: number;
  designFailed: number;
  starterFallbacks: number;
  sitesReady: number;
  buildFailed: number;
  qaFailed: number;
  qaFirstPass: string;
  avgDesignMinutes: number | null;
  avgDesignCostUsd: number | null;
}

async function statsFor(organizationId: string, from: Date, to: Date): Promise<DayStats> {
  const changes = await db
    .select({ entityId: auditLogs.entityId, after: auditLogs.after, before: auditLogs.before })
    .from(auditLogs)
    .where(and(eq(auditLogs.organizationId, organizationId), eq(auditLogs.action, "project.status_changed"), gte(auditLogs.createdAt, from), lt(auditLogs.createdAt, to)));
  const to_ = (s: string) => changes.filter((c) => (c.after as { status?: string } | null)?.status === s);
  const fromQa = changes.filter((c) => (c.before as { status?: string } | null)?.status === "qa");
  const qaPass = fromQa.filter((c) => (c.after as { status?: string } | null)?.status === "ready_for_launch").length;

  const ds = await db
    .select({ source: designs.source, aiUsage: designs.aiUsage })
    .from(designs)
    .innerJoin(projects, eq(projects.id, designs.projectId))
    .where(and(eq(projects.organizationId, organizationId), gte(designs.createdAt, from), lt(designs.createdAt, to)));
  const ai = ds.filter((d) => d.aiUsage);
  return {
    designsReady: to_("design_internal_review").length + to_("design_client_review").filter((c) => (c.before as { status?: string } | null)?.status === "design_generating").length,
    designFailed: to_("design_failed").length,
    starterFallbacks: ds.filter((d) => d.source === "starter").length,
    sitesReady: to_("ready_for_launch").length,
    buildFailed: to_("build_failed").length,
    qaFailed: to_("qa_failed").length,
    qaFirstPass: fromQa.length ? `${qaPass}/${fromQa.length}` : "n/a",
    avgDesignMinutes: ai.length ? Math.round(ai.reduce((n, d) => n + (d.aiUsage!.durationMs ?? 0), 0) / ai.length / 60_000) : null,
    avgDesignCostUsd: ai.length ? Math.round((ai.reduce((n, d) => n + costOf(d.aiUsage), 0) / ai.length) * 100) / 100 : null,
  };
}

function digestMarkdown(orgName: string, day: string, stats: Record<string, unknown>, summary: DigestSummary | null): string {
  const s = stats as { yesterday: DayStats; previous7Days: DayStats; topProblems: { fingerprint: string; count: number; cause: string }[]; openIncidents: number };
  const row = (k: keyof DayStats) => `| ${k} | ${s.yesterday[k] ?? "—"} | ${s.previous7Days[k] ?? "—"} |`;
  return [
    `# Ops digest — ${orgName} — ${day}`,
    "",
    summary ? `**${summary.headline}**\n\n${summary.points.map((p) => `- ${p}`).join("\n")}\n\n**Fix next**\n\n${summary.fixes.map((f, i) => `${i + 1}. ${f}`).join("\n")}` : "_(numbers only — AI summary skipped)_",
    "",
    "| Metric | Yesterday | Previous 7 days |",
    "|---|---|---|",
    ...(Object.keys(s.yesterday) as (keyof DayStats)[]).map(row),
    "",
    `Open incidents: ${s.openIncidents}`,
    "",
    "## Top problems (30 days)",
    ...s.topProblems.map((p) => `- **${p.fingerprint}** × ${p.count} — ${p.cause}`),
    "",
  ].join("\n");
}

/** Writes yesterday's digest for every agency with activity. Idempotent per agency and day. */
export async function dailyDigest(input: { day?: string } = {}): Promise<{ written: number }> {
  const day = input.day ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const from = new Date(`${day}T00:00:00Z`);
  const to = new Date(from.getTime() + 86_400_000);
  const weekFrom = new Date(from.getTime() - 7 * 86_400_000);
  const orgs = await db.select({ id: organizations.id, name: organizations.name, slug: organizations.slug }).from(organizations);
  let written = 0;

  for (const org of orgs) {
    if (await db.query.opsDigests.findFirst({ where: and(eq(opsDigests.organizationId, org.id), eq(opsDigests.day, day)) })) continue;
    const [yesterday, previous7Days] = await Promise.all([statsFor(org.id, from, to), statsFor(org.id, weekFrom, from)]);
    const active = Object.values(yesterday).some((v) => typeof v === "number" && v > 0);
    if (!active) continue;

    const since30 = new Date(to.getTime() - 30 * 86_400_000);
    const top = await db
      .select({ fingerprint: opsIncidents.fingerprint, count: sql<number>`count(*)::int`, cause: sql<string>`max(${opsIncidents.explanation}->>'cause')` })
      .from(opsIncidents)
      .where(and(eq(opsIncidents.organizationId, org.id), gte(opsIncidents.createdAt, since30)))
      .groupBy(opsIncidents.fingerprint)
      .orderBy(desc(sql`count(*)`))
      .limit(5);
    const [{ open } = { open: 0 }] = await db
      .select({ open: sql<number>`count(*)::int` })
      .from(opsIncidents)
      .where(and(eq(opsIncidents.organizationId, org.id), eq(opsIncidents.state, "open")));
    const stats = { yesterday, previous7Days, topProblems: top, openIncidents: open, knownCauses: KNOWN_CAUSES.length };

    let summary: DigestSummary | null = null;
    let usage: AiUsageTotals | null = null;
    if (await canSpend()) {
      try {
        const r = await summarizeDigest(stats);
        summary = r.summary;
        usage = r.usage;
      } catch (e) {
        console.warn("[ops] digest summary failed:", (e as Error).message);
      }
    }
    const [row] = await db
      .insert(opsDigests)
      .values({ organizationId: org.id, day, stats, summary, source: summary ? "ai" : "rule", aiUsage: usage ? addUsage(null, "ops-digest", usage) : null })
      .onConflictDoNothing()
      .returning();
    if (!row) continue;
    written++;

    const md = digestMarkdown(org.name, day, stats, summary);
    await mkdir(OPS_DIR, { recursive: true });
    await writeFile(path.join(OPS_DIR, `digest-${day}-${org.slug}.md`), md);

    const headline = summary?.headline ?? `${yesterday.sitesReady} site(s) ready, ${yesterday.designFailed + yesterday.buildFailed + yesterday.qaFailed} failure(s), ${open} open incident(s).`;
    const title = `Daily ops digest — ${day}`;
    const recipients = await admins(org.id);
    if (recipients.length) {
      await db.insert(notifications).values(recipients.map((r) => ({ userId: r.id, type: "ops.digest", title, body: headline, link: `/admin/ops?day=${day}` })));
      for (const r of recipients) {
        try {
          await mailer.sendMail({
            from: process.env.MAIL_FROM ?? "ACF Builder <no-reply@acfb.localhost>",
            to: `${r.name} <${r.email}>`,
            subject: title,
            text: `${md}\n\nOpen: ${APP_URL}/admin/ops?day=${day}\n`,
          });
        } catch (e) {
          console.warn("[ops] digest email failed", (e as Error).message);
        }
      }
    }
    await writeAudit(db, { organizationId: org.id, actorType: "ai_agent", actorId: null, action: "ops.digest_created", entityType: "ops_digest", entityId: row.id, after: { day, source: row.source } });
  }
  return { written };
}
