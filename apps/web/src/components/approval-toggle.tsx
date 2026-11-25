"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { setAgencyClientApproval, setProjectClientApproval } from "@/app/admin/settings-actions";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";

type Choice = "default" | "on" | "off";

/** An on/off switch (role="switch"). */
function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "bg-primary" : "bg-border",
      )}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[22px]" : "translate-x-0.5")} />
    </button>
  );
}

/** Project page (Admins): must the client approve the design before WordPress is built? */
export function ProjectApprovalToggle({ projectId, value, agencyDefault, canEdit }: { projectId: string; value: boolean | null; agencyDefault: boolean; canEdit: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const effective = value ?? agencyDefault;
  const save = (v: Choice) =>
    start(async () => {
      setError(null);
      const r = await setProjectClientApproval({ projectId, value: v });
      if (!r.ok) return setError(r.error);
      router.refresh();
    });

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold">
          <ShieldCheck size={16} className="text-muted" /> Client approval
        </h3>
        <div className="flex items-center gap-2">
          <span className={cn("text-xs font-medium", effective ? "text-primary" : "text-muted")}>{effective ? "On" : "Off"}</span>
          <Switch checked={effective} disabled={!canEdit || busy} label="Client approval" onChange={(v) => save(v ? "on" : "off")} />
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">
        {effective
          ? "The client approves the design (portal or review link) before WordPress is built."
          : "An Admin approves the design in internal review, then WordPress is built. The client isn't asked."}
      </p>
      <p className="mt-2 text-xs text-muted">
        {value === null ? (
          <>Following the agency default ({agencyDefault ? "on" : "off"}).</>
        ) : (
          <>
            Set for this project.{" "}
            {canEdit && (
              <button type="button" disabled={busy} onClick={() => save("default")} className="cursor-pointer font-medium text-primary hover:underline disabled:opacity-50">
                Use agency default ({agencyDefault ? "on" : "off"})
              </button>
            )}
          </>
        )}
      </p>
      {!canEdit && <p className="mt-2 text-xs text-muted">Only Admins can change this.</p>}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </Card>
  );
}

/** Settings page (Admins): agency default for every project without its own choice. */
export function AgencyApprovalToggle({ value, canEdit }: { value: boolean; canEdit: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <label className="flex items-center gap-3 text-sm">
        <Switch
          checked={value}
          disabled={!canEdit || busy}
          label="Client approval by default"
          onChange={(v) =>
            start(async () => {
              setError(null);
              const r = await setAgencyClientApproval(v);
              if (!r.ok) return setError(r.error);
              router.refresh();
            })
          }
        />
        <span>{value ? "On — the client approves the design first" : "Off — an Admin approves and the site is built"}</span>
      </label>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
