"use client";

import { useActionState, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui";
import { setCustomerId, type CustomerIdResult } from "./actions";

/** Customer ID (the partner's own reference) with an Edit button (Admins). */
export function CustomerIdEditor({ clientId, customerId, canEdit }: { clientId: string; customerId: string | null; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: CustomerIdResult, form: FormData) => {
    const r = await setCustomerId(prev, form);
    if (r?.ok) setEditing(false);
    return r;
  }, null);
  const current = state?.ok ? state.customerId : customerId;

  if (!editing)
    return (
      <span className="inline-flex items-center gap-1 text-sm">
        <span className="text-muted">Customer ID</span>
        <span className="font-mono">{current ?? "—"}</span>
        {canEdit && (
          <button type="button" onClick={() => setEditing(true)} title="Change customer ID" className="cursor-pointer rounded p-1 text-muted hover:bg-background hover:text-foreground">
            <Pencil size={12} />
          </button>
        )}
      </span>
    );

  return (
    <form action={action} className="inline-flex flex-wrap items-center gap-2">
      <input type="hidden" name="clientId" value={clientId} />
      <label className="text-xs text-muted" htmlFor="customerId">
        Customer ID
      </label>
      <input
        id="customerId"
        name="customerId"
        defaultValue={current ?? ""}
        autoFocus
        maxLength={80}
        placeholder="Leave empty to remove"
        className="h-8 w-56 rounded-lg border border-border bg-surface px-2 font-mono text-sm outline-none focus:border-primary"
      />
      <Button size="sm" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
      <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>
        Cancel
      </Button>
      {state && !state.ok && <span className="w-full text-xs text-danger">{state.error}</span>}
    </form>
  );
}
