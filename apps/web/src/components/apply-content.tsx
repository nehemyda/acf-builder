"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Wand2 } from "lucide-react";
import type { ContentChange } from "@acfb/industries";
import { applyContentChanges } from "@/app/admin/content-actions";
import { Button } from "@/components/ui";

/** "Content changes not on the design/site yet" + the button that applies them with AI. */
export function ApplyContentChanges({
  projectId,
  target,
  changes,
  blocked,
}: {
  projectId: string;
  target: "design" | "site";
  changes: ContentChange[];
  /** Why it can't run right now (shown instead of the button). */
  blocked: string | null;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const shown = changes.slice(0, 6);
  return (
    <div className="mb-4 rounded-xl border border-primary/30 bg-primary-soft/60 p-4 text-sm">
      <div className="font-medium">
        {changes.length} content change{changes.length === 1 ? "" : "s"} not on the {target === "site" ? "WordPress site" : "design"} yet
      </div>
      <ul className="mt-2 space-y-1 text-xs text-muted">
        {shown.map((c) => (
          <li key={c.fieldId} className="break-words">
            <span className="font-medium text-foreground">{c.label}:</span> {c.after}
          </li>
        ))}
        {changes.length > shown.length && <li>…and {changes.length - shown.length} more</li>}
      </ul>
      <p className="mt-2 text-xs text-muted">
        {target === "site"
          ? "The AI agent updates the staging site (snapshot first). You approve the change before it stays; then publish to live as usual."
          : "The AI updates the text on the current design and keeps its look. A new design version is made for review."}
      </p>
      {blocked ? (
        <p className="mt-3 text-xs font-medium text-foreground">{blocked}</p>
      ) : (
        <Button
          size="sm"
          className="mt-3"
          disabled={busy}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await applyContentChanges(projectId);
              if (!r.ok) return setError(r.error);
              if (r.redirect) router.push(r.redirect);
              else router.refresh();
            })
          }
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Apply to the {target === "site" ? "site" : "design"} with AI
        </Button>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
