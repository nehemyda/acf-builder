"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, Trash2, X } from "lucide-react";
import { Button, Card, Input, Label, inputClass } from "@/components/ui";
import type { Brand } from "@/lib/brand";
import { cn } from "@/lib/utils";
import {
  addPortalLogin,
  addTeamMember,
  removeLogin,
  resetLoginPassword,
  saveClientDetails,
  savePartnerProfile,
  setTeamRole,
  type FormResult,
} from "./settings-actions";

function Field({ id, name, label, hint, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name ?? id} {...props} />
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Status({ state }: { state: FormResult }) {
  if (!state) return null;
  if (!state.ok) return <p className="text-sm text-danger">{state.error}</p>;
  return state.message ? <p className="text-sm text-success">{state.message}</p> : null;
}

/** Sign-in details shown once after a login is created or its password reset. */
function OneTimePassword({ email, password, onClose }: { email: string; password: string; onClose?: () => void }) {
  return (
    <div className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <p>Share these sign-in details. The password is shown only once.</p>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer text-muted hover:text-foreground">
            <X size={14} />
          </button>
        )}
      </div>
      <div className="mt-2 rounded-md bg-surface p-2 font-mono text-xs">
        {email}
        <br />
        {password}
      </div>
    </div>
  );
}

/* ---------------- Partner ---------------- */

export function PartnerProfileForm({ orgId, name, brand, canEdit }: { orgId: string; name: string; brand: Brand; canEdit: boolean }) {
  const [state, action, pending] = useActionState(savePartnerProfile, null);
  const [color, setColor] = useState(brand.color ?? "");
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="orgId" value={orgId} />
      <fieldset disabled={!canEdit || pending} className="space-y-4">
        <Field id="name" label="Partner name" defaultValue={name} required hint="Used inside the platform (partner list, activity)." />
        <div className="border-t border-border pt-4">
          <h3 className="text-sm font-semibold">White label</h3>
          <p className="mt-0.5 mb-3 text-xs text-muted">What this partner&apos;s clients see in the portal and on the public CC form, instead of ACF Builder.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="brandName" label="Brand name" defaultValue={brand.name ?? ""} placeholder={name} />
            <div className="space-y-1.5">
              <Label htmlFor="brandColor">Brand colour</Label>
              <div className="flex gap-2">
                <input
                  type="color"
                  aria-label="Pick brand colour"
                  value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#4f46e5"}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-1 disabled:cursor-not-allowed"
                />
                <input id="brandColor" name="brandColor" value={color} onChange={(e) => setColor(e.target.value)} placeholder="#0f6b5c" className={cn(inputClass, "h-10 font-mono")} />
              </div>
            </div>
            <Field id="supportEmail" label="Support email" type="email" defaultValue={brand.supportEmail ?? ""} placeholder="help@youragency.com" />
            <Field id="supportPhone" label="Support phone" type="tel" defaultValue={brand.supportPhone ?? ""} />
            <Field id="website" label="Website" type="url" defaultValue={brand.website ?? ""} placeholder="https://youragency.com" />
          </div>
        </div>
      </fieldset>
      {canEdit && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
          <Status state={state} />
        </div>
      )}
    </form>
  );
}

/* ---------------- Logins (team and client portal) ---------------- */

/** "Add team member" / "Add login" form. */
export function AddLoginForm({ kind, clientId }: { kind: "team" | "client"; clientId?: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(kind === "team" ? addTeamMember : addPortalLogin, null);
  const done = state?.ok && state.password ? state : null;
  return (
    <div className="space-y-3">
      {done && <OneTimePassword email={done.email!} password={done.password!} />}
      {!open ? (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <Plus size={14} /> {kind === "team" ? "Add team member" : "Add login"}
        </Button>
      ) : (
        <Card className="p-4">
          <form action={action} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
            {clientId && <input type="hidden" name="clientId" value={clientId} />}
            <Field id={`${kind}-login-name`} name="name" label="Name" required />
            <Field id={`${kind}-login-email`} name="email" label="Email" type="email" required />
            {kind === "team" ? (
              <div className="space-y-1.5">
                <Label htmlFor="team-login-role">Role</Label>
                <select id="team-login-role" name="role" defaultValue="designer" className={cn(inputClass, "h-10")}>
                  <option value="designer">Designer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? "Adding…" : "Add"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
          {state && !state.ok && <p className="mt-2 text-sm text-danger">{state.error}</p>}
        </Card>
      )}
    </div>
  );
}

/** Per-login actions: role (team only), new temporary password, remove. */
export function LoginActions({ membershipId, email, role, team }: { membershipId: string; email: string; role?: "admin" | "designer"; team: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState<{ email: string; password: string } | null>(null);
  const run = (fn: () => Promise<FormResult>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r && !r.ok) return setError(r.error);
      if (r?.ok && r.password) setPw({ email: r.email!, password: r.password });
      router.refresh();
    });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {team && role && (
          <select
            aria-label={`Role for ${email}`}
            value={role}
            disabled={busy}
            onChange={(e) => run(() => setTeamRole({ membershipId, role: e.target.value as "admin" | "designer" }))}
            className={cn(inputClass, "h-8 w-auto py-0 text-xs")}
          >
            <option value="admin">Admin</option>
            <option value="designer">Designer</option>
          </select>
        )}
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          title="Set a new temporary password (signs them out)"
          onClick={() => {
            if (confirm(`Set a new temporary password for ${email}? They will be signed out.`)) run(() => resetLoginPassword({ membershipId }));
          }}
        >
          <KeyRound size={14} /> New password
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          aria-label={`Remove ${email}`}
          title="Remove this login"
          className="text-danger hover:text-danger"
          onClick={() => {
            if (confirm(`Remove ${email}? They will no longer be able to sign in here.`)) run(() => removeLogin({ membershipId }));
          }}
        >
          <Trash2 size={14} />
        </Button>
      </div>
      {error && <p className="text-right text-xs text-danger">{error}</p>}
      {pw && <OneTimePassword email={pw.email} password={pw.password} onClose={() => setPw(null)} />}
    </div>
  );
}

/* ---------------- Client ---------------- */

export function ClientDetailsForm({
  client,
  canEdit,
}: {
  client: { id: string; businessName: string; contactName: string | null; contactEmail: string | null; contactPhone: string | null; customerId: string | null };
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(saveClientDetails, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="clientId" value={client.id} />
      <fieldset disabled={!canEdit || pending} className="grid gap-4 sm:grid-cols-2">
        <Field id="businessName" label="Business name" defaultValue={client.businessName} required />
        <Field id="customerId" label="Customer ID" defaultValue={client.customerId ?? ""} placeholder="Your own reference, e.g. from your CRM" />
        <Field id="contactName" label="Contact name" defaultValue={client.contactName ?? ""} />
        <Field id="contactPhone" label="Contact phone" type="tel" defaultValue={client.contactPhone ?? ""} />
        <Field
          id="contactEmail"
          label="Contact email"
          type="email"
          defaultValue={client.contactEmail ?? ""}
          hint="Where we write to the client. Their sign-in email is under Portal logins."
        />
      </fieldset>
      {canEdit && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
          <Status state={state} />
        </div>
      )}
    </form>
  );
}
