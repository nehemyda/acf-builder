"use client";

import { useActionState } from "react";
import { Button, Card, Input, Label } from "@/components/ui";
import { createClientAccount } from "../actions";

export function NewClientForm() {
  const [state, action, pending] = useActionState(createClientAccount, null);
  return (
    <Card className="h-fit p-5">
      <h3 className="mb-4 font-semibold">Add a client</h3>
      <form action={action} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="businessName">Business name</Label>
          <Input id="businessName" name="businessName" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contactName">Contact name</Label>
          <Input id="contactName" name="contactName" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Contact email (login)</Label>
          <Input id="email" name="email" type="email" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone">Phone</Label>
          <Input id="phone" name="phone" type="tel" />
        </div>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating…" : "Create client & login"}
        </Button>
      </form>
      {state && !state.ok && <p className="mt-3 text-sm text-danger">{state.error}</p>}
      {state?.ok && (
        <div className="mt-4 rounded-lg border border-success/30 bg-success/5 p-3 text-sm">
          <div className="font-medium text-success">Client created</div>
          <p className="mt-1">Share these sign-in details with the client. The password is shown only once.</p>
          <div className="mt-2 rounded-md bg-surface p-2 font-mono text-xs">
            {state.email}
            <br />
            {state.password}
          </div>
        </div>
      )}
    </Card>
  );
}
