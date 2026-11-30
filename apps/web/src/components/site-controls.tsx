"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, ChevronRight, Lock, LockOpen, LogIn, Copy, ExternalLink, Eye, Globe, History, Loader2, Plug, RefreshCw, Rocket, RotateCcw, Send, XCircle } from "lucide-react";
import type { ProjectStatus } from "@acfb/shared";
import { publishToLive, pullWordPressEdits, setLiveLock, stagingHasUnpublishedEdits, updateStagingPlugins, wpAdminLoginLink, restoreSiteSnapshot, revealWpPassword, takeManualSnapshot } from "@/app/admin/site-actions";
import { staffTransition } from "@/app/admin/actions";
import { Badge, Button, Card } from "@/components/ui";
import { BuildProgress } from "@/components/build-progress";
import type { BuildProgressInfo } from "@/lib/build-progress-types";
import type { PendingItem } from "./site-card";
import { cn, timeAgo } from "@/lib/utils";

interface Props {
  projectId: string;
  status: ProjectStatus;
  admin: boolean;
  failure: string | null;
  placeholders: number;
  live: { url: string; currentStep: string | null; lastBuiltAt: string | null; sameAsStaging: boolean; pluginsPending: boolean; unlockedUntil: string | null } | null;
  site: { slug: string; status: string; wpAdminUser: string; repo: string } | null;
  env: { url: string; currentStep: string | null; steps: string[]; themeCommit: string | null; wpVersion: string | null; phpVersion: string | null; lastBuiltAt: string | null } | null;
  deployments: { id: string; status: string; trigger: string; error: string | null; toCommit: string | null; createdAt: string }[];
  snapshots: { id: string; env: string; reason: string; note: string | null; themeCommit: string | null; sizeBytes: number | null; createdAt: string }[];
  progress: BuildProgressInfo | null;
  /** What staging has that live doesn't (since the last publish), from the activity log. */
  pending: PendingItem[];
}

const STEPS: [string, string][] = [
  ["db", "Database"],
  ["container", "WordPress container"],
  ["wp_install", "WordPress installed"],
  ["plugins", "ACF Pro + plugins"],
  ["theme", "Theme deployed"],
  ["content", "Pages & ACF content"],
];

const REASON: Record<string, string> = {
  provisioned: "After provisioning",
  built: "After build",
  pre_build: "Before build",
  pre_restore: "Before restore",
  pre_agent: "Before AI edit",
  launch: "Launch",
  pre_publish: "Before publish",
  published: "Published",
  nightly: "Nightly",
  manual: "Manual",
};

const fmtSize = (b: number | null) => (b ? (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`) : "");

export function SiteControls({ projectId, status, admin, failure, placeholders, live, site, env, deployments, snapshots, progress, pending }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [confirmLaunch, setConfirmLaunch] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [allSnaps, setAllSnaps] = useState(false);
  const [confirmUnlock, setConfirmUnlock] = useState(false);
  const [confirmPlugins, setConfirmPlugins] = useState(false);
  // Edits made straight in staging wp-admin (pages, settings, plugin installs) since the last publish.
  // null = still checking, "error" = couldn't check (Publish stays available).
  const [wpEdits, setWpEdits] = useState<boolean | "error" | null>(null);
  const [wpEditInfo, setWpEditInfo] = useState<{ at: string | null; edits: string[] }>({ at: null, edits: [] });
  const checkEdits = status === "live" && Boolean(live);
  const liveBuilt = live?.lastBuiltAt ?? null;
  useEffect(() => {
    if (!checkEdits) return;
    let stop = false;
    const check = async () => {
      const r = await stagingHasUnpublishedEdits(projectId);
      if (stop) return;
      setWpEdits(r.ok ? r.changed : "error");
      setWpEditInfo(r.ok ? { at: r.changedAt, edits: r.edits } : { at: null, edits: [] });
    };
    void check();
    // Back from editing staging in another tab → check again.
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      stop = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [checkEdits, liveBuilt, projectId]);
  const working = status === "provisioning" || status === "building" || status === "launching" || Boolean(env?.currentStep) || Boolean(live?.currentStep);

  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [working, router]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "Failed");
      after?.();
      router.refresh();
    });

  const lastDeploy = deployments[0];
  const hasNew = Boolean(live && (!live.sameAsStaging || wpEdits === true || wpEdits === "error"));

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold">
          <Globe size={18} className="text-primary" /> WordPress site
        </div>
        {site && <Badge tone={site.status === "ready" ? "success" : site.status === "error" ? "danger" : "primary"}>{site.status}</Badge>}
      </div>

      {/* Build → QA → launch: the stage tracker; other background work (AI edit, publish) keeps the simple banner. */}
      {["provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "launching"].includes(status) && <BuildProgress status={status} info={progress} />}
      {working && !["provisioning", "building", "launching"].includes(status) && (
        <div className="flex items-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary">
          <Loader2 size={14} className="animate-spin" /> {live?.currentStep ?? env?.currentStep ?? (status === "provisioning" ? "Provisioning…" : status === "launching" ? "Launching…" : "Building…")}
        </div>
      )}

      {(status === "provisioning" || status === "building" || status === "build_failed") && (
        <ol className="space-y-1 text-sm">
          {STEPS.map(([k, label]) => {
            const done = env?.steps.includes(k);
            return (
              <li key={k} className={cn("flex items-center gap-2", done ? "text-foreground" : "text-muted")}>
                {done ? <CheckCircle2 size={14} className="text-success" /> : <span className="ml-0.5 h-3 w-3 rounded-full border border-border" />} {label}
              </li>
            );
          })}
        </ol>
      )}

      {status === "build_failed" && (
        <div className="space-y-2 rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm">
          <div className="flex items-center gap-2 font-medium text-danger">
            <XCircle size={14} /> Build failed
          </div>
          <p className="break-words text-xs">{failure ?? lastDeploy?.error ?? "See History for the error."}</p>
          {admin && (
            <Button size="sm" disabled={busy} onClick={() => run(() => staffTransition({ projectId, to: "provisioning" }))}>
              <RefreshCw size={14} /> Retry build
            </Button>
          )}
        </div>
      )}

      {admin && ["qa_failed", "ready_for_launch", "live"].includes(status) && (
        <a href={`/admin/projects/${projectId}/agent`} className="flex items-center justify-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-sm font-medium text-primary hover:bg-primary/15">
          ✨ Chat with AI to change the site
        </a>
      )}

      {admin && (status === "qa" || status === "qa_failed") && (
        <Button size="sm" variant="secondary" disabled={busy || working} onClick={() => run(() => staffTransition({ projectId, to: "building" }))}>
          <RefreshCw size={14} /> Rebuild site
        </Button>
      )}

      {/* Launch: staging → live */}
      {admin && status === "ready_for_launch" && (
        <div className="space-y-2 rounded-lg border border-success/30 bg-success/5 p-3">
          {confirmLaunch ? (
            <>
              <p className="text-sm font-medium">Launch this site?</p>
              <p className="text-xs text-muted">
                A live copy is created at <span className="font-mono">{site?.slug}.acfb.localhost</span> and opened to search engines. Staging stays as it is.
              </p>
              {placeholders > 0 && (
                <p className="text-xs font-medium text-warning">Heads-up: {placeholders} “NEEDS CONTENT” placeholder(s) are still on the site and will be visible to visitors.</p>
              )}
              <div className="flex gap-2">
                <Button size="sm" disabled={busy} onClick={() => run(() => staffTransition({ projectId, to: "launching" }), () => setConfirmLaunch(false))}>
                  <Rocket size={14} /> Launch now
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmLaunch(false)}>
                  Not yet
                </Button>
              </div>
            </>
          ) : (
            <Button className="w-full" onClick={() => setConfirmLaunch(true)}>
              <Rocket size={16} /> Launch site
            </Button>
          )}
          {failure && <p className="break-words text-xs text-danger">Last launch failed: {failure}</p>}
        </div>
      )}

      {/* Environments: same layout for live and staging. */}
      {(live || (site && env)) && (
        <div className="divide-y divide-border rounded-lg border border-border">
          {live && (
            <EnvRow
              label="Live"
              tone="success"
              url={live.url}
              built={live.lastBuiltAt}
              login={admin ? <WpLoginButton projectId={projectId} envName="live" onError={setError} label={live.unlockedUntil ? "Log in to wp-admin" : "Log in (view only)"} /> : null}
              extra={
                live.unlockedUntil ? (
                  <div className="flex items-center justify-between gap-2 rounded-md bg-warning/10 px-2 py-1.5 text-xs text-warning">
                    <span className="flex items-center gap-1">
                      <LockOpen size={12} /> Unlocked until{" "}
                      <time suppressHydrationWarning>{new Date(live.unlockedUntil).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
                    </span>
                    {admin && (
                      <button className="cursor-pointer font-medium hover:underline disabled:opacity-50" disabled={busy} onClick={() => run(() => setLiveLock(projectId, 0))}>
                        Lock now
                      </button>
                    )}
                  </div>
                ) : confirmUnlock ? (
                  <div className="space-y-2 rounded-md border border-warning/30 bg-warning/5 p-2 text-xs">
                    <p className="text-muted">
                      For emergencies only. Text and photo edits made on live are merged back into the design; plugin or settings changes there are replaced by staging at the next publish. It locks again by itself.
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" disabled={busy || working} onClick={() => run(() => setLiveLock(projectId, 30), () => setConfirmUnlock(false))}>
                        <LockOpen size={14} /> Unlock 30 min
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmUnlock(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="flex items-center gap-1" title="Edit on staging (or with the AI chat), then publish">
                      <Lock size={12} /> wp-admin is read-only
                    </span>
                    {admin && (
                      <button className="cursor-pointer hover:text-foreground hover:underline" onClick={() => setConfirmUnlock(true)}>
                        Unlock…
                      </button>
                    )}
                  </div>
                )
              }
            />
          )}
          {site && env && (
            <EnvRow
              label="Staging"
              tone="neutral"
              url={env.url}
              built={env.lastBuiltAt}
              login={admin ? <WpLoginButton projectId={projectId} envName="staging" onError={setError} /> : null}
              extra={
                admin && ["qa_failed", "ready_for_launch", "live"].includes(status) ? (
                  confirmPlugins ? (
                    <div className="space-y-2 rounded-md border border-border bg-background p-2 text-xs">
                      <p className="text-muted">
                        Backs up staging, updates ACF Pro, Rank Math, Safe SVG and any other plugins, checks the site (restores it if it breaks) and runs QA.{live ? " Then publish to put them live." : ""}
                      </p>
                      <div className="flex gap-2">
                        <Button size="sm" disabled={busy || working} onClick={() => run(() => updateStagingPlugins(projectId), () => setConfirmPlugins(false))}>
                          <Plug size={14} /> Update plugins
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmPlugins(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted hover:text-foreground hover:underline disabled:opacity-50" disabled={working} onClick={() => setConfirmPlugins(true)}>
                      <Plug size={12} /> Update plugins…
                    </button>
                  )
                ) : null
              }
            />
          )}
          {admin && live && status === "live" && (
            <div className="space-y-2 bg-background/60 p-3">
              {/* Publish only when staging has something live doesn't. */}
              {confirmPublish ? (
                <>
                  <div className="rounded-md border border-border bg-surface p-2">
                    <div className="mb-1 text-xs font-medium">What will be published</div>
                    <ul className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
                      {pending.map((it, i) => (
                        <li key={i} className={cn("flex gap-1.5", it.warn && "text-warning")}>
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
                          <span className="min-w-0">
                            <span className="font-medium">{it.label}</span>
                            {it.detail && <span className={cn("block break-words", !it.warn && "text-muted")}>{it.detail}</span>}
                            <span className="block text-[10px] text-muted">
                              {it.by ?? "System"} · {timeAgo(it.at)}
                            </span>
                          </span>
                        </li>
                      ))}
                      {wpEdits === true && (
                        <li className="flex gap-1.5">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
                          <span className="min-w-0">
                            <span className="font-medium">Edits made in staging wp-admin</span>
                            <span className="block break-words text-muted">
                              {wpEditInfo.edits.length ? wpEditInfo.edits.slice(0, 6).join("; ") : "Settings, plugins or media (no page text changes)."}
                            </span>
                            {wpEditInfo.at && <span className="block text-[10px] text-muted">Last change {timeAgo(wpEditInfo.at)}</span>}
                          </span>
                        </li>
                      )}
                      {pending.length === 0 && wpEdits !== true && <li className="text-muted">Nothing recorded since the last publish{wpEdits === null ? " (still checking staging…)" : ""}.</li>}
                    </ul>
                  </div>
                  <p className="text-xs text-muted">Only changed files are copied; the database is swapped in at once. Live is backed up first and restored automatically if anything fails.</p>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy || working} onClick={() => run(() => publishToLive(projectId), () => setConfirmPublish(false))}>
                      <Send size={14} /> Publish
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmPublish(false)}>
                      Cancel
                    </Button>
                  </div>
                </>
              ) : (
                <Button size="sm" className="w-full" variant={hasNew ? "primary" : "secondary"} disabled={working || !hasNew} onClick={() => setConfirmPublish(true)}>
                  <Send size={14} /> Publish staging → live
                </Button>
              )}
              <p className={cn("text-xs", hasNew && wpEdits !== "error" ? "text-warning" : "text-muted")}>
                {!live.sameAsStaging
                  ? live.pluginsPending
                    ? "Staging has plugin updates that are not live yet."
                    : "Staging has changes that are not live yet."
                  : wpEdits === true
                    ? "Staging has wp-admin edits that are not live yet."
                    : wpEdits === "error"
                      ? "Couldn't check staging for edits — publish if you changed something there."
                      : wpEdits === null
                        ? "Checking staging for changes…"
                        : "Nothing new to publish — live matches staging."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Secondary links and details. */}
      {(["qa", "qa_failed", "ready_for_launch", "launching", "live"].includes(status) || (admin && site && env)) && (
        <div className="space-y-2 text-sm">
          {["qa", "qa_failed", "ready_for_launch", "launching", "live"].includes(status) && (
            <a href={`/admin/projects/${projectId}/qa`} className="flex items-center justify-between rounded-md px-1 py-0.5 font-medium text-primary hover:underline">
              {status === "qa" ? "QA running — view report" : status === "qa_failed" ? "QA failed — view report" : "QA report"} <ChevronRight size={14} />
            </a>
          )}
          {admin && ["qa_failed", "ready_for_launch", "live"].includes(status) && (
            <div className="flex items-start justify-between gap-2 px-1 text-xs text-muted">
              <span>WP admin edits are merged in before every AI edit, rebuild and publish.</span>
              <button className="shrink-0 cursor-pointer font-medium text-primary hover:underline disabled:opacity-50" disabled={busy || working} onClick={() => run(() => pullWordPressEdits(projectId))}>
                Pull now
              </button>
            </div>
          )}
          {admin && site && env && (
            <details className="group rounded-lg bg-background px-3 py-2 text-xs">
              <summary className="flex cursor-pointer list-none items-center justify-between text-muted hover:text-foreground">
                <span>Login & server details</span>
                <ChevronRight size={14} className="transition-transform group-open:rotate-90" />
              </summary>
              <div className="mt-2 space-y-2">
                <div className="font-mono">
                  User: {site.wpAdminUser}
                  <br />
                  Password:{" "}
                  {password ? (
                    <>
                      {password}{" "}
                      <button className="inline-flex cursor-pointer align-middle text-muted hover:text-foreground" title="Copy" onClick={() => navigator.clipboard.writeText(password)}>
                        <Copy size={12} />
                      </button>
                    </>
                  ) : (
                    <button
                      className="inline-flex cursor-pointer items-center gap-1 text-primary hover:underline"
                      onClick={() =>
                        run(async () => {
                          const r = await revealWpPassword(projectId);
                          if (r.ok) setPassword(r.password);
                          return r;
                        })
                      }
                    >
                      <Eye size={12} /> Show (logged)
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1 text-muted">
                  <span>WordPress {env.wpVersion ?? "—"}</span>
                  <span>PHP {env.phpVersion ?? "—"}</span>
                  <span>Theme {env.themeCommit?.slice(0, 7) ?? "—"}</span>
                  <span>{env.lastBuiltAt ? `Built ${timeAgo(env.lastBuiltAt)}` : "Not built yet"}</span>
                </div>
              </div>
            </details>
          )}
        </div>
      )}

      {snapshots.length > 0 && (
        <div className="border-t border-border pt-3">
          <div className="mb-1 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-sm font-medium">
              <History size={14} /> Backups
              <span className="text-xs font-normal text-muted">({snapshots.length})</span>
            </div>
            {admin && (
              <Button size="sm" variant="ghost" disabled={busy || working} onClick={() => run(() => takeManualSnapshot(projectId))}>
                <Camera size={14} /> Take
              </Button>
            )}
          </div>
          <ul className="space-y-0.5 text-xs">
            {(allSnaps ? snapshots : snapshots.slice(0, 3)).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-background" title={s.note ?? undefined}>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-medium">
                    {REASON[s.reason] ?? s.reason}
                    <span className={cn("rounded px-1 text-[10px] uppercase", s.env === "live" ? "bg-success/15 text-success" : "bg-border/60 text-muted")}>{s.env}</span>
                  </div>
                  <div className="text-muted">
                    {timeAgo(s.createdAt)}
                    {fmtSize(s.sizeBytes) && ` · ${fmtSize(s.sizeBytes)}`}
                  </div>
                </div>
                {admin &&
                  (confirmRestore === s.id ? (
                    <span className="flex shrink-0 gap-1">
                      <Button size="sm" variant="danger" disabled={busy || working} onClick={() => run(() => restoreSiteSnapshot(projectId, s.id), () => setConfirmRestore(null))}>
                        Restore
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmRestore(null)}>
                        No
                      </Button>
                    </span>
                  ) : (
                    <button className="flex shrink-0 cursor-pointer items-center gap-1 text-muted hover:text-foreground disabled:opacity-40" disabled={working} onClick={() => setConfirmRestore(s.id)} title="Restore this backup (the current state is backed up first)">
                      <RotateCcw size={12} /> Restore
                    </button>
                  ))}
              </li>
            ))}
          </ul>
          {snapshots.length > 3 && (
            <button className="mt-1 cursor-pointer px-2 text-xs font-medium text-primary hover:underline" onClick={() => setAllSnaps((v) => !v)}>
              {allSnaps ? "Show fewer" : `Show all ${snapshots.length}`}
            </button>
          )}
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </Card>
  );
}

/** One environment (live / staging): name, address on one line, open + wp-admin login. */
function EnvRow({ label, tone, url, built, login, extra }: { label: string; tone: "success" | "neutral"; url: string; built: string | null; login: React.ReactNode; extra?: React.ReactNode }) {
  const host = url.replace(/^https?:\/\//, "");
  return (
    <div className="space-y-1.5 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium">
          <span className={cn("h-2 w-2 rounded-full", tone === "success" ? "bg-success" : "bg-muted/60")} /> {label}
        </span>
        <span className="text-xs text-muted">{built ? `Built ${timeAgo(built)}` : ""}</span>
      </div>
      <a href={url} target="_blank" rel="noreferrer" title={host} className="flex min-w-0 items-center gap-1 text-xs text-primary hover:underline">
        <span className="truncate">{host}</span> <ExternalLink size={11} className="shrink-0" />
      </a>
      {login && <div className="text-xs">{login}</div>}
      {extra}
    </div>
  );
}

/** One-click wp-admin login: a one-time link (60 s), opened in a new tab. */
function WpLoginButton({ projectId, envName, onError, className, label = "Log in to wp-admin" }: { projectId: string; envName: "staging" | "live"; onError: (e: string | null) => void; className?: string; label?: string }) {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      className={cn("inline-flex cursor-pointer items-center gap-1 font-medium text-primary hover:underline disabled:cursor-wait disabled:opacity-60", className)}
      title={`Log in to the ${envName} wp-admin as the site admin (one-time link)`}
      onClick={async () => {
        onError(null);
        // Open the tab now (in the click) so pop-up blockers allow it, then send it to the link.
        const tab = window.open("about:blank", "_blank");
        setPending(true);
        try {
          const r = await wpAdminLoginLink(projectId, envName);
          if (!r.ok) {
            tab?.close();
            onError(`wp-admin login: ${r.error}`);
          } else if (tab) {
            tab.opener = null;
            tab.location.href = r.url;
          } else window.location.href = r.url;
        } finally {
          setPending(false);
        }
      }}
    >
      {pending ? <Loader2 size={12} className="animate-spin" /> : <LogIn size={12} />} {pending ? "Logging in…" : label}
    </button>
  );
}
