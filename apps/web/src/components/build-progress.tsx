"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import type { ProjectStatus } from "@acfb/shared";
import type { BuildProgressInfo } from "@/lib/build-progress-types";
import { cn } from "@/lib/utils";

/** The stages after design approval, in order. */
const STAGES: { key: string; short: string; title: string; expect: number }[] = [
  { key: "design_approved", short: "Approved", title: "Design approved", expect: 15 },
  { key: "provisioning", short: "WordPress", title: "Setting up WordPress", expect: 60 },
  { key: "building", short: "Build", title: "Building the pages", expect: 75 },
  { key: "qa", short: "QA", title: "Running quality checks", expect: 180 },
  { key: "ready_for_launch", short: "Launch-ready", title: "Ready for launch", expect: 0 },
  { key: "launching", short: "Launching", title: "Launching the live site", expect: 60 },
  { key: "live", short: "Live", title: "Live", expect: 0 },
];

const ACTIVE: ProjectStatus[] = ["design_approved", "provisioning", "building", "qa", "launching"];
const FAILED: Partial<Record<ProjectStatus, string>> = { build_failed: "building", qa_failed: "qa" };

/** QA phases in the order the checks run (matched against the worker's current step). */
const QA_PHASES: [RegExp, string][] = [
  [/^Visual/i, "Comparing pages with the approved design"],
  [/^Accessibility/i, "Accessibility & SEO"],
  [/links/i, "Checking links"],
  [/contact form/i, "Testing the contact form"],
  [/^Lighthouse/i, "Lighthouse (speed & best practices)"],
];
const SETUP_STEPS = ["db", "container", "wp_install", "plugins"];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Animated progress for build → QA → launch. Refreshes itself while something is running. */
export function BuildProgress({ status, info, className }: { status: ProjectStatus; info: BuildProgressInfo | null; className?: string }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const active = ACTIVE.includes(status);

  useEffect(() => {
    if (!active) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const refresh = setInterval(() => router.refresh(), 4000);
    return () => {
      clearInterval(tick);
      clearInterval(refresh);
    };
  }, [active, router]);

  const failedAt = FAILED[status];
  const stageKey = failedAt ?? status;
  // Launch stages appear only once launching has started.
  const stages = STAGES.filter((s) => !["launching", "live"].includes(s.key) || status === "launching" || status === "live");
  const current = stages.findIndex((s) => s.key === stageKey);
  if (current < 0) return null;
  // Learned durations (this agency's past runs) replace the built-in guesses.
  const expectOf = (key: string) => info?.expect?.[key] ?? STAGES.find((x) => x.key === key)?.expect ?? 0;
  const stage = { ...stages[current]!, expect: expectOf(stages[current]!.key) };

  const elapsed = info?.since ? Math.max(0, (now - new Date(info.since).getTime()) / 1000) : null;
  // Known sub-progress (setup steps, QA phase), else an estimate from time — never shown as finished while running.
  let known = 0;
  let detail = info?.step ?? null;
  if (status === "provisioning") known = SETUP_STEPS.filter((k) => info?.doneSteps.includes(k)).length / SETUP_STEPS.length;
  if (status === "qa" && info?.step) {
    const i = QA_PHASES.findIndex(([re]) => re.test(info.step!));
    if (i >= 0) {
      known = (i + 0.5) / QA_PHASES.length;
      detail = `${QA_PHASES[i]![1]} · ${i + 1} of ${QA_PHASES.length}`;
      const page = info.step.split(":")[1]?.trim();
      if (page) detail += ` · ${page}`;
    }
  }
  // Time-based estimate eases towards 90% (63% of that at the usual duration), so an overrun slows down instead of stalling.
  const timed = elapsed != null && stage.expect ? 0.9 * (1 - Math.exp(-elapsed / stage.expect)) : 0;
  const pct = Math.round(Math.min(0.95, Math.max(known, timed, 0.04)) * 100);
  // Time left until the next resting point (launch-ready, or live while launching).
  const endKey = status === "launching" ? "live" : "ready_for_launch";
  const end = stages.findIndex((x) => x.key === endKey);
  const later = stages.slice(current + 1, end < 0 ? undefined : end).reduce((n, x) => n + expectOf(x.key), 0);
  const leftSec = Math.max(stage.expect * (1 - Math.max(known, timed)), elapsed != null ? stage.expect - elapsed : stage.expect, 0) + later;

  return (
    <div className={cn("space-y-3 rounded-lg border border-border bg-surface p-3", className)}>
      {/* Stage dots */}
      <ol className="grid" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
        {stages.map((s, i) => {
          const done = i < current || (!active && !failedAt && i === current);
          const now_ = i === current && active;
          const failed = i === current && Boolean(failedAt);
          return (
            <li key={s.key} className="relative flex flex-col items-center gap-1 text-center">
              {/* Connector to the next stage (centre to centre, behind the dots). */}
              {i < stages.length - 1 && (
                <span className="absolute left-[calc(50%+14px)] right-[calc(-50%+14px)] top-[9px] h-0.5 overflow-hidden rounded bg-border">
                  {i < current && <span className="absolute inset-0 bg-success" />}
                  {i === current && active && <span className="acfb-flow absolute inset-y-0 w-1/2 bg-primary" />}
                </span>
              )}
              <span
                className={cn(
                  "relative grid h-5 w-5 place-items-center rounded-full border-2 text-white transition-colors",
                  done && "border-success bg-success",
                  now_ && "border-primary bg-primary-soft",
                  failed && "border-danger bg-danger",
                  !done && !now_ && !failed && "border-border bg-surface",
                )}
              >
                {done && <Check size={12} strokeWidth={3} />}
                {failed && <X size={12} strokeWidth={3} />}
                {now_ && (
                  <>
                    <span className="absolute inset-0 animate-ping rounded-full bg-primary/30" />
                    <span className="h-2 w-2 rounded-full bg-primary" />
                  </>
                )}
              </span>
              <span className={cn("px-0.5 text-[10px] leading-tight", i === current ? "font-medium text-foreground" : "text-muted")}>{s.short}</span>
            </li>
          );
        })}
      </ol>

      {/* Current stage */}
      {active ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-primary">
              <Loader2 size={14} className="shrink-0 animate-spin" /> <span className="truncate">{stage.title}</span>
            </span>
            <span className="shrink-0 tabular-nums text-xs text-muted">
              {leftSec >= 30 ? `~${Math.ceil(leftSec / 60)} min left · ` : ""}
              {pct}%
            </span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-primary-soft" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={stage.title}>
            <div className="acfb-stripes h-full rounded-full bg-primary transition-[width] duration-1000 ease-out" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-start justify-between gap-2 text-xs text-muted">
            <span className="min-w-0 break-words">{detail ?? "Working…"}</span>
            {elapsed != null && (
              <span className="shrink-0 tabular-nums">
                {clock(elapsed)}
                {stage.expect ? ` / ~${Math.round(stage.expect / 60) || 1} min` : ""}
              </span>
            )}
          </div>
        </div>
      ) : failedAt ? (
        <p className="text-sm font-medium text-danger">{status === "qa_failed" ? "Quality checks found problems" : "The build failed"}</p>
      ) : (
        <p className="flex items-center gap-1.5 text-sm font-medium text-success">
          <Check size={14} /> {status === "live" ? "The site is live" : "Built and checked — ready for launch"}
        </p>
      )}
    </div>
  );
}
