"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bot, Check, CheckCircle2, ExternalLink, Eye, Loader2, RefreshCw, Send, Undo2, XCircle } from "lucide-react";
import type { ProjectStatus } from "@acfb/shared";
import { decideAgent, sendChatMessage, undoDesignChat } from "@/app/admin/agent-actions";
import { publishToLive } from "@/app/admin/site-actions";
import { Badge, Button } from "@/components/ui";
import { timeAgo } from "@/lib/utils";

export type ChatStage = "design" | "site" | "none";

export interface SessionView {
  id: string;
  kind: "design" | "site";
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
  resultDesignId: string | null;
  /** Site chats: the check for edits made directly in WordPress, done before the AI starts. */
  wpSync: { changes: string[]; warnings: string[] } | null;
}

const EXAMPLES: Record<"design" | "site", string[]> = {
  design: ["Make the hero warmer and more inviting", "Use a darker green for the buttons", "Add an FAQ section about parking to the home page", "Shorten the About page story"],
  site: ["Make the Book buttons green", "Add an FAQ about insurance on the home page", "Change the footer background to the brand color", "Replace the placeholder images with real photos"],
};

const STATUS: Record<string, { label: string; tone: "neutral" | "primary" | "success" | "warning" | "danger" }> = {
  planning: { label: "Thinking", tone: "primary" },
  working: { label: "Editing", tone: "primary" },
  awaiting_approval: { label: "Check it", tone: "warning" },
  applied: { label: "Done", tone: "success" },
  discarded: { label: "Undone", tone: "neutral" },
  failed: { label: "Not done", tone: "danger" },
};

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string") return v;
  const s = JSON.stringify(v);
  return s.length > 140 ? `${s.slice(0, 140)}…` : s;
}

/** Older runs stored technical labels ("Home › Designed section › nodes › 6 › text"): tidy for display. */
function friendly(label: string): { where: string; what: string } {
  const parts = label.replace(/ › nodes › \d+/g, "").replace("Designed section", "Section").split(" › ").filter(Boolean);
  if (parts.length <= 1) return { where: "", what: parts[0] ?? label };
  return { where: parts.slice(0, 2).join(" · "), what: parts.slice(2).join(" › ") || "content" };
}

export function AgentChat({
  projectId,
  stage,
  projectStatus,
  canEdit,
  currentDesignId,
  stagingUrl,
  live,
  messages,
}: {
  projectId: string;
  stage: ChatStage;
  projectStatus: ProjectStatus;
  canEdit: boolean;
  currentDesignId: string | null;
  stagingUrl: string | null;
  live: { url: string; sameAsStaging: boolean } | null;
  messages: SessionView[];
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const running = messages.some((m) => m.status === "planning" || m.status === "working");
  const waiting = messages.find((m) => m.status === "awaiting_approval");
  const last = messages[messages.length - 1];

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [running, router]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length, last?.status]);

  const blocked =
    stage === "none"
      ? "The AI chat is available once a design exists, and again after the site is built."
      : projectStatus === "design_client_review"
        ? "The client is reviewing this version. Click “Request changes” in the design preview (Admins can do it for the client), then chat."
        : projectStatus === "design_generating"
          ? "A design version is being generated — chat when it's ready."
          : projectStatus === "qa"
            ? "QA is checking the site — chat when it finishes."
            : !canEdit
              ? "Only Admins can change a built site."
              : null;

  const send = () =>
    start(async () => {
      setError(null);
      const r = await sendChatMessage(projectId, text);
      if (!r.ok) return setError(r.error);
      setText("");
      router.refresh();
    });

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "Failed");
      after?.();
      setTimeout(() => router.refresh(), 1500);
      router.refresh();
    });

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      {/* Thread */}
      <div className="space-y-5 pb-4">
        {messages.length === 0 && (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">
            <Bot size={28} className="mx-auto mb-2 text-primary" />
            Tell the AI what to change — or paste the client&apos;s email. Follow up as you would with a designer: “a bit darker”, “undo the FAQ part”…
          </div>
        )}
        {messages.map((m) => {
          const isLast = m.id === last?.id;
          return (
            <div key={m.id} className="space-y-2">
              {/* You */}
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-white">
                  <div className="whitespace-pre-wrap break-words">{m.request}</div>
                  <div className="mt-1 text-right text-[10px] text-white/70">
                    {m.by} · {timeAgo(m.createdAt)}
                  </div>
                </div>
              </div>
              {/* AI */}
              <div className="flex gap-2">
                <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                  <Bot size={15} />
                </span>
                <div className="min-w-0 max-w-[90%] flex-1 space-y-3 rounded-2xl rounded-tl-sm border border-border bg-surface px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone={STATUS[m.status]?.tone ?? "neutral"}>{STATUS[m.status]?.label ?? m.status}</Badge>
                    <span className="text-[10px] text-muted">
                      {m.kind === "design" ? "Design" : "Staging site"}
                      {m.usage && ` · ${m.usage}`}
                    </span>
                  </div>

                  {(m.status === "planning" || m.status === "working") && (
                    <p className="flex items-center gap-2 text-primary">
                      <Loader2 size={14} className="animate-spin" />
                      {m.status === "planning" ? (m.kind === "site" ? "Checking WordPress for direct edits, then working out what to change…" : "Working out what to change…") : m.kind === "design" ? "Editing the design…" : "Taking a backup and editing the staging site…"}
                    </p>
                  )}
                  {m.wpSync && (
                    <p className="flex items-start gap-1.5 text-xs text-muted">
                      <RefreshCw size={12} className="mt-0.5 shrink-0" />
                      <span>
                        {m.wpSync.changes.length
                          ? `Checked WordPress first and kept ${m.wpSync.changes.length} edit${m.wpSync.changes.length === 1 ? "" : "s"} made there: ${m.wpSync.changes.slice(0, 4).join("; ")}${m.wpSync.changes.length > 4 ? "…" : ""}`
                          : "Checked WordPress first — no direct edits to merge."}
                        {m.wpSync.warnings.length > 0 && <span className="block text-warning">{m.wpSync.warnings.join(" ")}</span>}
                      </span>
                    </p>
                  )}
                  {m.summary && <p>{m.summary}</p>}
                  {m.error && <p className="flex gap-1.5 text-danger"><XCircle size={15} className="mt-0.5 shrink-0" /> {m.error}</p>}

                  {m.changes.length > 0 && (
                    <details open={isLast} className="rounded-lg border border-border">
                      <summary className="cursor-pointer px-3 py-2 text-xs font-medium">What changed ({m.changes.length})</summary>
                      <ul className="divide-y divide-border border-t border-border">
                        {m.changes.slice(0, 30).map((c, i) => {
                          const f = friendly(c.label);
                          return (
                            <li key={i} className="space-y-1 px-3 py-2">
                              <div className="text-xs text-muted">
                                {f.where && <span className="font-medium text-foreground">{f.where} · </span>}
                                {f.what}
                              </div>
                              <div className="grid gap-1 text-xs sm:grid-cols-2 sm:gap-3">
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
                    </details>
                  )}

                  {m.shots.some((s) => s.after) && (
                    <details className="rounded-lg border border-border">
                      <summary className="cursor-pointer px-3 py-2 text-xs font-medium">Before / after screenshots</summary>
                      <div className="space-y-3 border-t border-border p-3">
                        {m.shots.map((s) => (
                          <div key={s.page}>
                            <div className="mb-1 text-xs capitalize text-muted">{s.page} page</div>
                            <div className="grid grid-cols-2 gap-2">
                              {(["before", "after"] as const).map((k) =>
                                s[k] ? (
                                  <a key={k} href={s[k]} target="_blank" rel="noreferrer">
                                    <div className="mb-0.5 text-[10px] text-muted">{k === "before" ? "Before" : "After"}</div>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={s[k]} alt={`${s.page} ${k}`} className="max-h-64 w-full rounded border border-border object-cover object-top" />
                                  </a>
                                ) : (
                                  <div key={k} />
                                ),
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {/* Actions */}
                  {m.kind === "site" && m.status === "awaiting_approval" && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <p className="text-xs text-muted">
                        It&apos;s on the staging site now.{" "}
                        {stagingUrl && (
                          <a href={stagingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                            Open staging <ExternalLink size={11} />
                          </a>
                        )}{" "}
                        Sending another message keeps it.
                      </p>
                      {canEdit && (
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" disabled={busy} onClick={() => act(() => decideAgent(projectId, m.id, "approve"))}>
                            <Check size={14} /> Keep
                          </Button>
                          <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(() => decideAgent(projectId, m.id, "discard"))}>
                            <Undo2 size={14} /> Undo
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                  {m.kind === "site" && m.status === "applied" && isLast && (
                    <div className="space-y-2 border-t border-border pt-3 text-xs">
                      <p className="flex items-center gap-1.5 font-medium text-success">
                        <CheckCircle2 size={14} /> Kept on the staging site.
                      </p>
                      {projectStatus === "live" && live ? (
                        live.sameAsStaging || published ? (
                          <p className="text-muted">{published ? "Publishing to the live site… about a minute." : "The live site already has this version."}</p>
                        ) : (
                          canEdit && (
                            <Button size="sm" disabled={busy} onClick={() => act(() => publishToLive(projectId), () => setPublished(true))}>
                              <Send size={14} /> Publish to live
                            </Button>
                          )
                        )
                      ) : (
                        <p className="text-muted">The site isn&apos;t live yet — changes go live when you launch it.</p>
                      )}
                    </div>
                  )}
                  {m.kind === "design" && m.status === "applied" && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                      <Link href={`/preview/${projectId}`} className="inline-flex items-center gap-1 rounded-lg bg-primary-soft px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15">
                        <Eye size={13} /> View the design
                      </Link>
                      {m.resultDesignId === currentDesignId && (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => undoDesignChat(projectId, m.id))}>
                          <Undo2 size={13} /> Undo
                        </Button>
                      )}
                    </div>
                  )}
                  {m.status === "discarded" && <p className="text-xs text-muted">{m.kind === "design" ? "Undone — the previous design version is back." : "Undone — staging was restored from the backup."}</p>}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {/* Composer (sticks to the bottom of the window) */}
      <div className="sticky bottom-0 -mx-4 border-t border-border bg-background/95 px-4 pb-4 pt-3 backdrop-blur">
        {error && <p role="alert" className="mb-2 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p>}
        {blocked ? (
          <p className="rounded-lg bg-surface px-3 py-3 text-sm text-muted">{blocked}</p>
        ) : (
          <>
            {messages.length === 0 && stage !== "none" && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {EXAMPLES[stage].map((ex) => (
                  <button key={ex} type="button" onClick={() => setText(ex)} className="cursor-pointer rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted hover:text-foreground">
                    {ex}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2 rounded-xl border border-border bg-surface p-2 focus-within:border-primary">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (!busy && !running && text.trim().length >= 3) send();
                  }
                }}
                rows={Math.min(8, Math.max(2, text.split("\n").length))}
                placeholder={running ? "The AI is working on your last message…" : "Describe a change, or paste the client's email…"}
                disabled={busy || running}
                className="max-h-56 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none"
              />
              <Button disabled={busy || running || text.trim().length < 3} onClick={send} aria-label="Send">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </Button>
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              Enter to send · Shift+Enter for a new line ·{" "}
              {stage === "design" ? "each message makes a new design version" : waiting ? "sending keeps the change above" : "a backup is taken first; only staging changes"}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
