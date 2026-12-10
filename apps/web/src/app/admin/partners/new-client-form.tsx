"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui";
import { createClientAccount } from "../actions";

/** "New client" button that opens the form (keeps the client list full width). */
export function NewClientButton() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Button onClick={() => setOpen((o) => !o)}>{open ? <X size={16} /> : <Plus size={16} />} {open ? "Close" : "New client"}</Button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(360px,calc(100vw-2rem))] shadow-xl">
          <NewClientForm />
        </div>
      )}
    </div>
  );
}

export function NewClientForm() {
  const [state, action, pending] = useActionState(createClientAccount, null);
  return (
    <Card className="h-fit p-5">
      <h3 className="mb-1 font-semibold">Add a client</h3>
      <p className="mb-4 text-sm text-muted">One client = one website. A second website for the same business is a new client (new order).</p>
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
        <div className="space-y-1.5">
          <Label htmlFor="customerId">Customer ID (optional)</Label>
          <Input id="customerId" name="customerId" placeholder="Your own reference, e.g. from your CRM" />
        </div>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating…" : "Create client & login"}
        </Button>
      </form>
      {state && !state.ok && <p className="mt-3 text-sm text-danger">{state.error}</p>}
      {state?.ok && (
        <div className="mt-4 rounded-lg border border-success/30 bg-success/5 p-3 text-sm">
          <div className="font-medium text-success">Client and order created</div>
          <div className="mt-1 font-mono text-xs">
            {state.agId} · {state.orderId}
          </div>
          <p className="mt-2">Share these sign-in details with the client so they can fill in the CC form. The password is shown only once.</p>
          <div className="mt-2 rounded-md bg-surface p-2 font-mono text-xs">
            {state.email}
            <br />
            {state.password}
          </div>
          <Link href={state.href} className="mt-3 inline-block font-medium text-primary hover:underline">
            Open client →
          </Link>
        </div>
      )}
    </Card>
  );
}
