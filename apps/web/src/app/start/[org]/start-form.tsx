"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button, Card, Input, Label } from "@/components/ui";
import { startIntake, type StartState } from "./actions";

export function StartForm({ org }: { org: string }) {
  const [state, action, pending] = useActionState<StartState, FormData>(startIntake.bind(null, org), undefined);
  return (
    <Card className="max-w-lg p-6">
      <form action={action} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="businessName">Business name</Label>
          <Input id="businessName" name="businessName" required maxLength={80} autoComplete="organization" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contactName">Your name</Label>
          <Input id="contactName" name="contactName" required maxLength={120} autoComplete="name" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" />
          <p className="text-xs text-muted">We email you a link to continue later, and your login once you submit.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone">Phone (optional)</Label>
          <Input id="phone" name="phone" type="tel" maxLength={40} autoComplete="tel" />
        </div>
        {/* Honeypot: hidden from people and screen readers; bots fill it. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label htmlFor="website">Website</label>
          <input id="website" name="website" tabIndex={-1} autoComplete="off" />
        </div>
        {state?.error && (
          <p className="text-sm text-danger">
            {state.error}{" "}
            {state.existing && (
              <Link href="/login?next=/portal" className="font-medium underline">
                Log in
              </Link>
            )}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Starting…" : "Start the form"}
        </Button>
      </form>
    </Card>
  );
}
