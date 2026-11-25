"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { setAgencyClientApproval, setProjectClientApproval } from "@/app/admin/settings-actions";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";

type Choice = "default" | "on" | "off";

function Segmented<T extends string>({ value, options, onChange, disabled }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" className="flex rounded-lg border border-border bg-background p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn("flex-1 cursor-pointer rounded-md px-2 py-1.5 font-medium disabled:cursor-not-allowed", value === o.value ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Project page (Admins): must the client approve the design before WordPress is built? */
export function ProjectApprovalToggle({ projectId, value, agencyDefault, canEdit }: { projectId: string; value: boolean | null; agencyDefault: boolean; canEdit: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const choice: Choice = value === null ? "default" : value ? "on" : "off";
  const effective = value ?? agencyDefault;

  return (
    <Card className="p-5">
      <h3 className="mb-1 flex items-center gap-2 font-semibold">
        <ShieldCheck size={16} className="text-muted" /> Client approval
      </h3>
      <p className="mb-3 text-xs text-muted">
        {effective
          ? "The client approves the design (portal or review link) before WordPress is built."
          : "An Admin approves the design in internal review, then WordPress is built. The client isn't asked."}
      </p>
      <Segmented<Choice>
        value={choice}
        disabled={!canEdit || busy}
        onChange={(v) =>
          start(async () => {
            setError(null);
            const r = await setProjectClientApproval({ projectId, value: v });
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
        options={[
          { value: "default", label: `Agency default (${agencyDefault ? "on" : "off"})` },
          { value: "on", label: "On" },
          { value: "off", label: "Off" },
        ]}
      />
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
      <Segmented<"on" | "off">
        value={value ? "on" : "off"}
        disabled={!canEdit || busy}
        onChange={(v) =>
          start(async () => {
            setError(null);
            const r = await setAgencyClientApproval(v === "on");
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
        options={[
          { value: "on", label: "On — client approves first" },
          { value: "off", label: "Off — Admin approves and builds" },
        ]}
      />
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
