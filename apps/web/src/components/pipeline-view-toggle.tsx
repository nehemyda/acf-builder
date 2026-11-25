"use client";

import { useRouter } from "next/navigation";
import { Columns3, List } from "lucide-react";
import { setPipelineView } from "@/app/admin/pipeline-actions";
import { cn } from "@/lib/utils";

/** Board / list switch for the pipeline. The choice is remembered (cookie) for next time. */
export function PipelineViewToggle({ view }: { view: string }) {
  const router = useRouter();
  const pick = async (v: "board" | "list") => {
    await setPipelineView(v);
    router.push(`/admin?view=${v}`);
  };
  return (
    <div role="radiogroup" aria-label="Pipeline view" className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-sm">
      {(
        [
          ["board", "Board", Columns3],
          ["list", "List", List],
        ] as const
      ).map(([v, label, Icon]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={view === v}
          onClick={() => pick(v)}
          className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5", view === v ? "bg-primary-soft font-medium text-primary" : "text-muted hover:text-foreground")}
        >
          <Icon size={14} /> {label}
        </button>
      ))}
    </div>
  );
}
