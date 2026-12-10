"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** An ID people quote (AG-…, PID), in mono, with a copy button. */
export function CopyId({ id, label, className }: { id: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-muted", className)}>
      {label && <span className="font-sans">{label}</span>}
      <span className="text-foreground">{id}</span>
      <button
        type="button"
        title="Copy ID"
        aria-label={`Copy ${id}`}
        onClick={async () => {
          await navigator.clipboard?.writeText(id).catch(() => undefined);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }}
        className="cursor-pointer rounded p-0.5 hover:bg-surface hover:text-foreground"
      >
        {done ? <Check size={12} /> : <Copy size={12} />}
      </button>
    </span>
  );
}
