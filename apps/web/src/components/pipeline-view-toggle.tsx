"use client";

import { useRouter } from "next/navigation";
import { Columns3, LayoutGrid, List } from "lucide-react";
import { setViewChoice } from "@/app/admin/pipeline-actions";
import { CLIENTS_VIEW_COOKIE, VIEW_COOKIE } from "@/lib/pipeline-view";
import { cn } from "@/lib/utils";

const ICONS = { board: Columns3, cards: LayoutGrid, list: List } as const;
type View = keyof typeof ICONS;

/** View switch (list / board / cards). The choice is remembered (cookie) for next time. */
export function ViewToggle({ view, views, path, cookie, label }: { view: string; views: View[]; path: string; cookie: string; label: string }) {
  const router = useRouter();
  const pick = async (v: View) => {
    await setViewChoice(cookie, v);
    router.push(`${path}?view=${v}`);
  };
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-sm">
      {views.map((v) => {
        const Icon = ICONS[v];
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={view === v}
            onClick={() => pick(v)}
            className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 capitalize", view === v ? "bg-primary-soft font-medium text-primary" : "text-muted hover:text-foreground")}
          >
            <Icon size={14} /> {v}
          </button>
        );
      })}
    </div>
  );
}

export function PipelineViewToggle({ view }: { view: string }) {
  return <ViewToggle view={view} views={["list", "board"]} path="/admin/pipeline" cookie={VIEW_COOKIE} label="Pipeline view" />;
}

export function ClientsViewToggle({ view, path }: { view: string; path: string }) {
  return <ViewToggle view={view} views={["list", "cards"]} path={path} cookie={CLIENTS_VIEW_COOKIE} label="Clients view" />;
}
