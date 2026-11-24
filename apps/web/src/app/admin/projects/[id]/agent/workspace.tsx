"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Circle, Loader2, Sparkles, Undo2, XCircle } from "lucide-react";
import type { ProjectStatus } from "@acfb/shared";
import { decideAgent, startAgent } from "@/app/admin/agent-actions";
import { Badge, Button, Card, Textarea } from "@/components/ui";
import { cn, timeAgo } from "@/lib/utils";

export interface SessionView {
  id: string;
  request: string;
  status: string;
  summary: string | null;
  plan: { op: string; page?: string; sectionId?: string; sectionType?: string; instruction: string; result?: string; note?: string }[];
  changes: { path: string; label: string; before: unknown; after: unknown }[];
  error: string | null;
  by: string;
  createdAt: string;
  usage: string | null;
  shots: { page: string; before?: string; after?: string }[];
}

const EXAMPLES = [
  "Make the Book Appointment buttons green and add an FAQ about insurance on the home page",
  "Use a warmer, friendlier tone in the home page hero",
  "Change the footer background to the brand color",
  "Replace the placeholder images with real photos",
];

const STATUS: Record<string, { label: string; tone: "neutral" | "primary" | "success" | "warning" | "danger" }> = {
  planning: { label: "Planning", tone: "primary" },
  working: { label: "Editing staging", tone: "primary" },
  awaiting_approval: { label: "Waiting for your approval", tone: "warning" },
  applied: { label: "Applied", tone: "success" },
  discarded: { label: "Discarded (restored)", tone: "neutral" },
  failed: { label: "Not applied", tone: "danger" },
};

const OP_LABEL: Record<string, string> = {
  edit_section: "Edit section",
  add_section: "Add section",
  remove_section: "Remove section",
  update_tokens: "Update colors / fonts",
  update_header: "Update header",
  update_footer: "Update footer",
  fill_stock_photos: "Add stock photos",
};

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string") return v;
  const s = JSON.stringify(v);
  return s.length > 160 ? `${s.slice(0, 160)}…` : s;
}

export function AgentWorkspace({
  projectId,
  canEdit,
  projectStatus,
  sessions,
  selected,
  actions,
}: {
  projectId: string;
  canEdit: boolean;
  projectStatus: ProjectStatus;
  sessions: { id: string; request: string; status: string; createdAt: string }[];
  selected: SessionView | null;
  actions: { seq: number; tool: string; ok: boolean; ms: number | null; output: string }[];
}) {
  const router = useRouter();
  const [request, setRequest] = useState("");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const running = selected && (selected.status === "planning" || selected.status === "working");
  const hasActive = sessions.some((s) => ["planning", "working", "awaiting_approval"].includes(s.status));

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [running, router]);

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await startAgent(projectId, request);
      if (!r.ok) return setError(r.error);
      setRequest("");
      router.push(`/admin/projects/${projectId}/agent?s=${r.sessionId}`);
      router.refresh();
    });

  const decide = (d: "approve" | "discard") =>
    selected &&
    start(async () => {
      setError(null);
      const r = await decideAgent(projectId, selected.id, d);
      if (!r.ok) return setError(r.error);
      setTimeout(() => router.refresh(), 1500);
      router.refresh();
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        {canEdit && (
          <Card className="space-y-3 p-5">
            <div className="flex items-center gap-2 font-semibold">
              <Sparkles size={18} className="text-primary" /> What should change?
            </div>
            <Textarea placeholder="e.g. Add an FAQ about insurance on the home page" value={request} onChange={(e) => setRequest(e.target.value)} disabled={hasActive || busy} />
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" disabled={hasActive} onClick={() => setRequest(ex)} className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:border-primary/40 hover:text-foreground cursor-pointer disabled:opacity-50">
                  {ex}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted">A snapshot is taken first. Changes go to staging only, and stay only if you approve.</p>
              <Button disabled={busy || hasActive || request.trim().length < 5} onClick={submit}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Run
              </Button>
            </div>
            {hasActive && !running && <p className="text-xs text-warning">Approve or discard the current change before starting another.</p>}
            {projectStatus === "qa" && <p className="text-xs text-muted">QA is running — the agent will be available when it finishes.</p>}
          </Card>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}

        {selected && (
          <Card className="space-y-5 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs text-muted">
                  {selected.by} · {timeAgo(selected.createdAt)}
                  {selected.usage && ` · ${selected.usage}`}
                </div>
                <div className="mt-1 font-medium">“{selected.request}”</div>
              </div>
              <Badge tone={STATUS[selected.status]?.tone ?? "neutral"}>{STATUS[selected.status]?.label ?? selected.status}</Badge>
            </div>

            {running && (
              <p className="flex items-center gap-2 text-sm text-primary">
                <Loader2 size={14} className="animate-spin" />
                {selected.status === "planning" ? "Planning the change…" : "Taking a snapshot, editing and deploying to staging…"}
              </p>
            )}
            {selected.summary && <p className="text-sm">{selected.summary}</p>}
            {selected.error && <p className="rounded-lg bg-danger/5 p-3 text-sm text-danger">{selected.error}</p>}

            {selected.plan.length > 0 && (
              <div>
                <div className="mb-2 text-sm font-semibold">Plan</div>
                <ol className="space-y-2">
                  {selected.plan.map((o, i) => (
                    <li key={i} className="flex gap-2 text-sm">
                      {o.result === "done" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" /> : o.result === "failed" ? <XCircle size={16} className="mt-0.5 shrink-0 text-danger" /> : <Circle size={16} className="mt-0.5 shrink-0 text-muted" />}
                      <div>
                        <span className="font-medium">{OP_LABEL[o.op] ?? o.op}</span>
                        {o.page && <span className="text-muted"> · {o.page}</span>}
                        {(o.sectionType || o.sectionId) && <span className="text-muted"> · {o.sectionType ?? o.sectionId}</span>}
                        <div className="text-muted">{o.instruction}</div>
                        {o.note && <div className={cn("text-xs", o.result === "failed" ? "text-danger" : "text-muted")}>{o.note}</div>}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {selected.changes.length > 0 && (
              <div>
                <div className="mb-2 text-sm font-semibold">Changes ({selected.changes.length})</div>
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full table-fixed text-xs">
                    <thead className="bg-background text-left text-muted">
                      <tr>
                        <th className="w-1/3 px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">Before</th>
                        <th className="px-3 py-2 font-medium">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {selected.changes.slice(0, 40).map((c, i) => (
                        <tr key={i} className="align-top">
                          <td className="px-3 py-2 font-medium">{c.label}</td>
                          <td className="break-words px-3 py-2 text-danger/80">{show(c.before)}</td>
                          <td className="break-words px-3 py-2 text-success">
                            {typeof c.after === "string" && /^#[0-9a-f]{6}$/i.test(c.after) && <span className="mr-1 inline-block h-3 w-3 rounded align-middle" style={{ background: c.after }} />}
                            {show(c.after)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selected.shots.length > 0 && (
              <div>
                <div className="mb-2 text-sm font-semibold">Before / after (staging, 1440px)</div>
                <div className="space-y-4">
                  {selected.shots.map((s) => (
                    <div key={s.page}>
                      <div className="mb-1 text-xs font-medium capitalize text-muted">{s.page}</div>
                      <div className="grid grid-cols-2 gap-3">
                        {(["before", "after"] as const).map((k) =>
                          s[k] ? (
                            <a key={k} href={s[k]} target="_blank" rel="noreferrer" className="block">
                              <div className="mb-1 text-xs text-muted">{k === "before" ? "Before" : "After"}</div>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={s[k]} alt={`${s.page} ${k}`} className="max-h-96 w-full rounded border border-border object-cover object-top" />
                            </a>
                          ) : (
                            <div key={k} className="grid h-24 place-items-center rounded border border-dashed border-border text-xs text-muted">
                              {k === "after" && running ? "Waiting…" : "—"}
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selected.status === "awaiting_approval" && canEdit && (
              <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <Button disabled={busy} onClick={() => decide("approve")}>
                  <Check size={16} /> Approve — keep on staging
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => decide("discard")}>
                  <Undo2 size={16} /> Discard — restore snapshot
                </Button>
                <span className="text-xs text-muted">The change is live on staging now so you can check it.</span>
              </div>
            )}

            {actions.length > 0 && (
              <details className="text-xs">
                <summary className="cursor-pointer text-muted">Agent log ({actions.length} steps)</summary>
                <ol className="mt-2 space-y-1 font-mono">
                  {actions.map((a) => (
                    <li key={a.seq} className={a.ok ? "" : "text-danger"}>
                      #{a.seq} {a.tool} {a.ms !== null && `· ${a.ms}ms`} · {a.output}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </Card>
        )}
      </div>

      <Card className="h-fit p-5">
        <h3 className="mb-3 font-semibold">History</h3>
        {sessions.length === 0 && <p className="text-sm text-muted">No AI changes yet.</p>}
        <ul className="space-y-2 text-sm">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/projects/${projectId}/agent?s=${s.id}`} className={cn("block rounded-lg border p-2.5 hover:bg-background", s.id === selected?.id ? "border-primary" : "border-border")}>
                <div className="line-clamp-2">{s.request}</div>
                <div className="mt-1 flex items-center justify-between text-xs text-muted">
                  <span>{timeAgo(s.createdAt)}</span>
                  <Badge tone={STATUS[s.status]?.tone ?? "neutral"}>{STATUS[s.status]?.label ?? s.status}</Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
