"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink } from "lucide-react";
import { setIntakeSettings } from "@/app/admin/settings-actions";
import { Button, inputClass } from "@/components/ui";
import { cn } from "@/lib/utils";

/** Settings: the public CC form link and what happens to new submissions. */
export function IntakeSettings({
  url,
  value,
  canEdit,
}: {
  url: string;
  value: { enabled: boolean; mode: "manual" | "auto"; minCompleteness: number; notifyOnStart: boolean };
  canEdit: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState(value);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(value);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-md border border-border bg-background px-2 py-1 text-sm">{url}</code>
        <Button
          variant="secondary"
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(url).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Copy size={14} /> {copied ? "Copied" : "Copy link"}
        </Button>
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary underline">
          Open <ExternalLink size={13} />
        </a>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.enabled} disabled={!canEdit} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />
        Public form is open (anyone with the link can start a website)
      </label>

      <label className={cn("flex items-center gap-2 text-sm", !v.enabled && "opacity-50")}>
        <input type="checkbox" checked={v.notifyOnStart} disabled={!canEdit || !v.enabled} onChange={(e) => setV({ ...v, notifyOnStart: e.target.checked })} />
        Notify the team when someone starts the form (a new lead), not only when they submit it
      </label>

      <fieldset className={cn("space-y-2 text-sm", !v.enabled && "opacity-50")} disabled={!canEdit || !v.enabled}>
        <legend className="mb-1 font-medium">New submissions</legend>
        <label className="flex items-start gap-2">
          <input type="radio" name="mode" checked={v.mode === "manual"} onChange={() => setV({ ...v, mode: "manual" })} className="mt-1" />
          <span>
            <strong className="font-medium">Manual review</strong> — your team reviews each form and approves it before any AI design starts.
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="mode" checked={v.mode === "auto"} onChange={() => setV({ ...v, mode: "auto" })} className="mt-1" />
          <span>
            <strong className="font-medium">Auto-start</strong> — start the AI design right away when the form is at least{" "}
            <input
              type="number"
              min={50}
              max={100}
              value={v.minCompleteness}
              onChange={(e) => setV({ ...v, minCompleteness: Math.max(50, Math.min(100, Number(e.target.value) || 80)) })}
              className={cn(inputClass, "inline-block h-7 w-16 px-2 py-0")}
            />
            % complete and the industry is supported. Others wait for manual review. Each design costs about $3–5 in AI, so use this
            once payment is collected first (coming later).
          </span>
        </label>
      </fieldset>

      {canEdit && (
        <div className="flex items-center gap-3">
          <Button
            type="button"
            disabled={!dirty || busy}
            onClick={() =>
              start(async () => {
                setMsg(null);
                const r = await setIntakeSettings(v);
                setMsg(r.ok ? "Saved" : r.error);
                router.refresh();
              })
            }
          >
            {busy ? "Saving…" : "Save"}
          </Button>
          {msg && <span className="text-sm text-muted">{msg}</span>}
        </div>
      )}
    </div>
  );
}
