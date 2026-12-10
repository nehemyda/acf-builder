"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setIncidentState } from "./actions";

/** Resolve / Ignore / Reopen buttons for one incident. */
export function IncidentActions({ incidentId, state }: { incidentId: string; state: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const set = (s: "open" | "resolved" | "ignored") =>
    start(async () => {
      setError(null);
      const r = await setIncidentState({ incidentId, state: s });
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  const btn = "cursor-pointer rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-primary-soft disabled:opacity-50";
  return (
    <div className="flex items-center gap-2">
      {state === "open" ? (
        <>
          <button type="button" className={btn} disabled={busy} onClick={() => set("resolved")}>
            Mark resolved
          </button>
          <button type="button" className={`${btn} text-muted`} disabled={busy} onClick={() => set("ignored")}>
            Ignore
          </button>
        </>
      ) : (
        <button type="button" className={btn} disabled={busy} onClick={() => set("open")}>
          Reopen
        </button>
      )}
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
}
