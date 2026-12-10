"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gauge } from "lucide-react";
import type { DesignSpeed } from "@acfb/db/settings";
import { setAgencyDesignSpeed, setProjectDesignSpeed } from "@/app/admin/settings-actions";
import { Card } from "@/components/ui";
import { buildTotal, minutes, SPEED_INFO, type StageTimes } from "@/lib/eta-shared";
import { cn } from "@/lib/utils";

const ORDER: DesignSpeed[] = ["fast", "standard", "best"];

/** Three-way picker: Fast / Standard / Best, each with its expected design time. */
function SpeedOptions({ value, times, disabled, onPick }: { value: DesignSpeed; times: StageTimes; disabled: boolean; onPick: (s: DesignSpeed) => void }) {
  return (
    <div role="radiogroup" aria-label="Design speed" className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface p-1">
      {ORDER.map((s) => {
        const on = s === value;
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => !on && onPick(s)}
            className={cn(
              "flex cursor-pointer flex-col items-center rounded-md px-2 py-1.5 text-center transition-colors disabled:cursor-not-allowed",
              on ? "bg-primary text-white shadow-sm" : "text-foreground hover:bg-primary-soft disabled:opacity-60",
            )}
          >
            <span className="text-sm font-medium">{SPEED_INFO[s].label}</span>
            <span className={cn("text-[11px] tabular-nums", on ? "text-white/85" : "text-muted")}>~{minutes(times.design[s])}</span>
          </button>
        );
      })}
    </div>
  );
}

function Estimate({ speed, times }: { speed: DesignSpeed; times: StageTimes }) {
  const based = times.designSamples[speed];
  return (
    <p className="mt-2 text-xs text-muted">
      {SPEED_INFO[speed].detail} Design ~{minutes(times.design[speed])}, then WordPress ~{minutes(buildTotal(times))} after approval.{" "}
      {based >= 2 ? `Based on your last ${Math.min(based, 12)} runs.` : "Estimated; gets more accurate as you run projects."}
    </p>
  );
}

/** Project page (Admins): design speed for this project's next design. */
export function ProjectDesignSpeed({
  projectId,
  value,
  agencyDefault,
  times,
  canEdit,
  locked,
}: {
  projectId: string;
  value: DesignSpeed | null;
  agencyDefault: DesignSpeed;
  times: StageTimes;
  canEdit: boolean;
  /** A design is being generated: the change applies to the next one. */
  locked?: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const effective = value ?? agencyDefault;
  const save = (v: DesignSpeed | "default") =>
    start(async () => {
      setError(null);
      const r = await setProjectDesignSpeed({ projectId, value: v });
      if (!r.ok) return setError(r.error);
      router.refresh();
    });

  return (
    <Card className="p-5">
      <h3 className="mb-3 flex items-center gap-2 font-semibold">
        <Gauge size={16} className="text-muted" /> Design speed
      </h3>
      <SpeedOptions value={effective} times={times} disabled={!canEdit || busy} onPick={save} />
      <Estimate speed={effective} times={times} />
      <p className="mt-2 text-xs text-muted">
        {value === null ? (
          <>Following the agency default ({SPEED_INFO[agencyDefault].label}).</>
        ) : (
          <>
            Set for this project.{" "}
            {canEdit && (
              <button type="button" disabled={busy} onClick={() => save("default")} className="cursor-pointer font-medium text-primary hover:underline disabled:opacity-50">
                Use agency default ({SPEED_INFO[agencyDefault].label})
              </button>
            )}
          </>
        )}
      </p>
      {locked && <p className="mt-2 text-xs text-muted">A design is being generated now; a change applies to the next design.</p>}
      {!canEdit && <p className="mt-2 text-xs text-muted">Only Admins can change this.</p>}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </Card>
  );
}

/** Settings page (Admins): agency default design speed. */
export function AgencyDesignSpeed({ value, times, canEdit }: { value: DesignSpeed; times: StageTimes; canEdit: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="max-w-md">
      <SpeedOptions
        value={value}
        times={times}
        disabled={!canEdit || busy}
        onPick={(s) =>
          start(async () => {
            setError(null);
            const r = await setAgencyDesignSpeed(s);
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
      />
      <Estimate speed={value} times={times} />
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
