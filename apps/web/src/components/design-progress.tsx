"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { minutes } from "@/lib/eta-shared";

/** What the design tracker shows while a design is being generated. */
export interface DesignProgressInfo {
  /** When the project entered design_generating (ISO). */
  since: string | null;
  /** Current step, from the design row. */
  step: "writing" | "photos" | "review" | "finishing";
  /** Is there an AI review step (not on Fast)? */
  review: boolean;
  /** Usual seconds for the whole design stage at this speed. */
  expect: number;
  /** Usual seconds for the WordPress build after approval. */
  buildExpect: number;
  speedLabel: string;
}

const STEP_TEXT: Record<DesignProgressInfo["step"], string> = {
  writing: "Writing the pages and sections",
  photos: "Adding photos and taking screenshots",
  review: "AI design review (critique, fix, keep the better version)",
  finishing: "Finishing up",
};

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Live progress + time left while a design is generated. Refreshes itself. */
export function DesignProgress({ info }: { info: DesignProgressInfo }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const refresh = setInterval(() => router.refresh(), 5000);
    return () => {
      clearInterval(tick);
      clearInterval(refresh);
    };
  }, [router]);

  const elapsed = info.since ? Math.max(0, (now - new Date(info.since).getTime()) / 1000) : 0;
  const left = info.expect - elapsed;
  // Known floor per step (generation is ~2/3 of the time with a review, most of it without).
  const floor = { writing: 0.03, photos: info.review ? 0.55 : 0.8, review: 0.65, finishing: 0.92 }[info.step];
  const timed = Math.min(0.95, elapsed / info.expect);
  const pct = Math.round(Math.min(0.97, Math.max(floor, timed)) * 100);
  const steps = info.review ? (["writing", "photos", "review"] as const) : (["writing", "photos"] as const);
  const stepNo = Math.min(steps.length, Math.max(1, steps.indexOf(info.step as never) + 1 || steps.length));

  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-surface p-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex min-w-0 items-center gap-1.5 font-medium text-primary">
          <Loader2 size={14} className="shrink-0 animate-spin" />
          <span className="truncate">{left > 0 ? `About ${minutes(left)} left` : "Taking a little longer than usual…"}</span>
        </span>
        <span className="shrink-0 tabular-nums text-xs text-muted">{pct}%</span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-primary-soft" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Design progress">
        <div className="acfb-stripes h-full rounded-full bg-primary transition-[width] duration-1000 ease-out" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex items-start justify-between gap-2 text-xs text-muted">
        <span className="min-w-0 break-words">
          {STEP_TEXT[info.step]} · step {stepNo} of {steps.length}
        </span>
        <span className="shrink-0 tabular-nums">
          {clock(elapsed)} / ~{minutes(info.expect)}
        </span>
      </div>
      <p className="text-xs text-muted">
        {info.speedLabel} speed. After the design is approved, WordPress takes about {minutes(info.buildExpect)}.
      </p>
    </div>
  );
}
