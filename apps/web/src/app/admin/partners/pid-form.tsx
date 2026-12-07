"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { CopyId } from "@/components/copy-id";
import { Button } from "@/components/ui";
import { setPartnerPid, type PidResult } from "./actions";

/** The partner's PID with an Edit button (super admin). Saving moves the page to the new PID URL. */
export function PidEditor({ orgId, pid }: { orgId: string; pid: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: PidResult, form: FormData) => {
    const r = await setPartnerPid(prev, form);
    if (r?.ok) {
      setEditing(false);
      router.replace(r.href);
    }
    return r;
  }, null);

  if (!editing)
    return (
      <span className="inline-flex items-center gap-1">
        <CopyId id={state?.ok ? state.pid : pid} label="PID" />
        <button type="button" onClick={() => setEditing(true)} title="Change PID" className="cursor-pointer rounded p-1 text-muted hover:bg-background hover:text-foreground">
          <Pencil size={12} />
        </button>
      </span>
    );

  return (
    <form action={action} className="inline-flex flex-wrap items-center gap-2">
      <input type="hidden" name="orgId" value={orgId} />
      <label className="text-xs text-muted" htmlFor="pid">
        PID
      </label>
      <input
        id="pid"
        name="pid"
        defaultValue={pid}
        autoFocus
        maxLength={8}
        className="h-8 w-28 rounded-lg border border-border bg-surface px-2 font-mono text-sm uppercase outline-none focus:border-primary"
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
