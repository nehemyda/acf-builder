"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Circle, ExternalLink, Loader2, Send, Sparkles, Undo2, XCircle } from "lucide-react";
import type { ProjectStatus } from "@acfb/shared";
import { decideAgent, startAgent } from "@/app/admin/agent-actions";
import { publishToLive } from "@/app/admin/site-actions";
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
  planning: { label: "AI is planning", tone: "primary" },
  working: { label: "AI is editing staging", tone: "primary" },
  awaiting_approval: { label: "Needs your decision", tone: "warning" },
  applied: { label: "Kept", tone: "success" },
  discarded: { label: "Undone", tone: "neutral" },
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

/** Older runs stored technical labels ("Home › Designed section › nodes › 6 › text"): tidy them for display. */
function friendly(label: string): { where: string; what: string } {
  const parts = label
    .replace(/ › nodes › \d+/g, "")
    .replace("Designed section", "Section")
    .split(" › ")
    .filter(Boolean);
  if (parts.length <= 1) return { where: "", what: parts[0] ?? label };
  return { where: parts.slice(0, 2).join(" · "), what: parts.slice(2).join(" › ") || "content" };
}

/** Where the selected change is in the flow: 1 describe · 2 AI edits staging · 3 you check · 4 publish. */
function stepOf(s: SessionView | null): number {
  if (!s) return 1;
  if (s.status === "planning" || s.status === "working") return 2;
  if (s.status === "awaiting_approval") return 3;
  if (s.status === "applied") return 4;
  return 1;
}

export function AgentWorkspace({
  projectId,
  canEdit,
  projectStatus,
  stagingUrl,
  live,
  sessions,
  selected,
  actions,
}: {
  projectId: string;
  canEdit: boolean;
  projectStatus: ProjectStatus;
  stagingUrl: string | null;
  live: { url: string; sameAsStaging: boolean } | null;
  sessions: { id: string; request: string; status: string; createdAt: string }[];
  selected: SessionView | null;
  actions: { seq: number; tool: string; ok: boolean; ms: number | null; output: string }[];
}) {
  const router = useRouter();
  const [request, setRequest] = useState("");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const running = selected && (selected.status === "planning" || selected.status === "working");
  const active = sessions.find((s) => ["planning", "working", "awaiting_approval"].includes(s.status));
  const latestId = sessions[0]?.id;
  const step = stepOf(selected?.id === latestId || active ? selected : null);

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

  const publish = () =>
    start(async () => {
      setError(null);
      const r = await publishToLive(projectId);
      if (!r.ok) return setError(r.error ?? "Could not publish");
      setPublished(true);
      router.refresh();
    });

  const composer = canEdit && !active && (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2 font-semibold">
        <Sparkles size={18} className="text-primary" /> What should change on the website?
      </div>
      <Textarea placeholder="e.g. Add an FAQ about insurance on the home page" value={request} onChange={(e) => setRequest(e.target.value)} disabled={busy || projectStatus === "qa"} />
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((ex) => (
          <button key={ex} type="button" onClick={() => setRequest(ex)} className="cursor-pointer rounded-full border border-border px-3 py-1 text-xs text-muted hover:border-primary/40 hover:text-foreground">
            {ex}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">A backup (snapshot) is taken first. Only the staging copy changes.</p>
        <Button disabled={busy || request.trim().length < 5 || projectStatus === "qa"} onClick={submit}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Make this change
        </Button>
      </div>
      {projectStatus === "qa" && <p className="text-xs text-muted">QA is running — you can ask for changes when it finishes.</p>}
    </Card>
  );

  return (
    <div className="space-y-6">
      <Steps step={step} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {error && (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          {/* A change that is running or waiting comes first; the request box is hidden until it's decided. */}
          {active && selected?.id !== active.id && (
            <Link href={`/admin/projects/${projectId}/agent?s=${active.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <AlertTriangle size={16} className="text-warning" /> A change is waiting for your decision: “{active.request.slice(0, 80)}”
              </span>
              <ArrowRight size={16} />
            </Link>
          )}

          {selected && (
            <Card className={cn("space-y-5 p-5", selected.status === "awaiting_approval" && "border-warning/50 ring-2 ring-warning/20")}>
              {/* Header: the request and where it stands */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-muted">
                    Asked by {selected.by} · {timeAgo(selected.createdAt)}
                    {selected.usage && ` · ${selected.usage}`}
                  </div>
                  <div className="mt-1 font-medium">“{selected.request}”</div>
                </div>
                <Badge tone={STATUS[selected.status]?.tone ?? "neutral"}>{STATUS[selected.status]?.label ?? selected.status}</Badge>
              </div>

              {running && (
                <p className="flex items-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary">
                  <Loader2 size={14} className="animate-spin" />
                  {selected.status === "planning" ? "Working out what to change…" : "Taking a backup, editing and updating the staging site…"}
                </p>
              )}

              {/* Decision first: what happened and the two choices */}
              {selected.status === "awaiting_approval" && (
                <div className="space-y-3 rounded-lg border border-warning/40 bg-warning/5 p-4">
                  <div className="font-semibold">Check the change, then keep it or undo it</div>
                  {selected.summary && <p className="text-sm">{selected.summary}</p>}
                  <p className="text-xs text-muted">
                    It&apos;s already on the staging site.{" "}
                    {stagingUrl && (
                      <a href={stagingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                        Open staging <ExternalLink size={11} />
                      </a>
                    )}
                  </p>
                  {canEdit ? (
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={busy} onClick={() => decide("approve")}>
                        <Check size={16} /> Keep this change
                      </Button>
                      <Button variant="secondary" disabled={busy} onClick={() => decide("discard")}>
                        <Undo2 size={16} /> Undo — restore the backup
                      </Button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">An Admin decides whether to keep it.</p>
                  )}
                </div>
              )}

              {selected.status === "applied" && (
                <div className="space-y-2 rounded-lg border border-success/30 bg-success/5 p-4 text-sm">
                  <div className="flex items-center gap-2 font-semibold text-success">
                    <CheckCircle2 size={16} /> Kept on the staging site
                  </div>
                  {selected.summary && <p>{selected.summary}</p>}
                  {projectStatus === "live" && live ? (
                    live.sameAsStaging || published ? (
                      <p className="text-xs text-muted">{published ? "Publishing to the live site… it takes about a minute." : "The live site already has this version."}</p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <span className="text-xs text-muted">The live site doesn&apos;t have it yet.</span>
                        {canEdit && (
                          <Button size="sm" disabled={busy} onClick={publish}>
                            <Send size={14} /> Publish to live
                          </Button>
                        )}
                      </div>
                    )
                  ) : (
                    <p className="text-xs text-muted">The site isn&apos;t live yet — this change goes live when you launch it from the project page.</p>
                  )}
                </div>
              )}
              {selected.status === "discarded" && <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">Undone — the staging site was restored from the backup.</p>}
              {selected.error && <p className="rounded-lg bg-danger/5 p-3 text-sm text-danger">{selected.error}</p>}
              {selected.status !== "awaiting_approval" && selected.status !== "applied" && selected.summary && <p className="text-sm">{selected.summary}</p>}

              {selected.changes.length > 0 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">What changed ({selected.changes.length})</div>
                  <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border text-sm">
                    {selected.changes.slice(0, 40).map((c, i) => {
                      const f = friendly(c.label);
                      return (
                        <li key={i} className="space-y-1 px-3 py-2.5">
                          <div className="text-xs text-muted">
                            {f.where && <span className="font-medium text-foreground">{f.where}</span>}
                            {f.where && " · "}
                            {f.what}
                          </div>
                          <div className="grid gap-1 sm:grid-cols-2 sm:gap-3">
                            <div className="break-words text-muted line-through decoration-danger/50">{show(c.before)}</div>
                            <div className="break-words text-success">
                              {typeof c.after === "string" && /^#[0-9a-f]{6}$/i.test(c.after) && <span className="mr-1 inline-block h-3 w-3 rounded align-middle" style={{ background: c.after }} />}
                              {show(c.after)}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {selected.shots.length > 0 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Before / after</div>
                  <div className="space-y-4">
                    {selected.shots.map((s) => (
                      <div key={s.page}>
                        <div className="mb-1 text-xs font-medium capitalize text-muted">{s.page} page · desktop</div>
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

              {(selected.plan.length > 0 || actions.length > 0) && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-xs text-muted">How the AI did it (plan and log)</summary>
                  <ol className="mt-3 space-y-2">
                    {selected.plan.map((o, i) => (
                      <li key={i} className="flex gap-2">
                        {o.result === "done" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" /> : o.result === "failed" ? <XCircle size={16} className="mt-0.5 shrink-0 text-danger" /> : <Circle size={16} className="mt-0.5 shrink-0 text-muted" />}
                        <div>
                          <span className="font-medium">{OP_LABEL[o.op] ?? o.op}</span>
                          {o.page && <span className="text-muted"> · {o.page}</span>}
                          <div className="text-muted">{o.instruction}</div>
                          {o.note && <div className={cn("text-xs", o.result === "failed" ? "text-danger" : "text-muted")}>{o.note}</div>}
                        </div>
                      </li>
                    ))}
                  </ol>
                  {actions.length > 0 && (
                    <ol className="mt-3 space-y-1 font-mono text-xs">
                      {actions.map((a) => (
                        <li key={a.seq} className={a.ok ? "text-muted" : "text-danger"}>
                          #{a.seq} {a.tool} {a.ms !== null && `· ${a.ms}ms`} · {a.output}
                        </li>
                      ))}
                    </ol>
                  )}
                </details>
              )}
            </Card>
          )}

          {composer}
          {canEdit && active && <p className="text-center text-xs text-muted">You can ask for another change once this one is kept or undone.</p>}
        </div>

        <Card className="h-fit p-5">
          <h3 className="mb-3 font-semibold">Earlier changes</h3>
          {sessions.length === 0 && <p className="text-sm text-muted">No AI changes yet.</p>}
          <ul className="space-y-2 text-sm">
            {sessions.map((s) => (
              <li key={s.id}>
                <Link href={`/admin/projects/${projectId}/agent?s=${s.id}`} className={cn("block rounded-lg border p-2.5 hover:bg-background", s.id === selected?.id ? "border-primary" : "border-border")}>
                  <div className="line-clamp-2">{s.request}</div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
                    <span>{timeAgo(s.createdAt)}</span>
                    <Badge tone={STATUS[s.status]?.tone ?? "neutral"}>{STATUS[s.status]?.label ?? s.status}</Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

/** The flow in four steps; the current one is highlighted. */
function Steps({ step }: { step: number }) {
  const items = ["Describe the change", "AI edits staging (backup first)", "You check: keep or undo", "Publish to live"];
  return (
    <ol className="grid gap-2 sm:grid-cols-4">
      {items.map((t, i) => {
        const n = i + 1;
        const done = n < step;
        const now = n === step;
        return (
          <li key={t} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-xs", now ? "border-primary bg-primary-soft font-medium text-primary" : done ? "border-success/30 text-success" : "border-border text-muted")}>
            <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold", now ? "bg-primary text-white" : done ? "bg-success text-white" : "bg-background")}>
              {done ? <Check size={11} /> : n}
            </span>
            {t}
          </li>
        );
      })}
    </ol>
  );
}
