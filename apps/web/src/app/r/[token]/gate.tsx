"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageSquarePlus } from "lucide-react";
import { Button, Input, Label } from "@/components/ui";
import { startGuestReview } from "../actions";

/** First visit on a review link: who is reviewing (shown on comments and approvals). */
export function GuestGate({ token, projectName }: { token: string; projectName: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <form
        className="w-full max-w-sm rounded-xl border border-border bg-surface p-8 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const r = await startGuestReview(token, { name, email });
            if (!r.ok) return setError(r.error);
            router.refresh();
          });
        }}
      >
        <div className="mb-4 grid h-10 w-10 place-items-center rounded-lg bg-primary-soft text-primary">
          <MessageSquarePlus size={20} />
        </div>
        <h1 className="text-lg font-semibold">Review the design for {projectName}</h1>
        <p className="mt-1 text-sm text-muted">Add comments right on the design and approve it when you&apos;re happy. Your name is shown with your comments.</p>
        <div className="mt-5 space-y-3">
          <div>
            <Label htmlFor="name">Your name</Label>
            <Input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        <Button className="mt-5 w-full" disabled={busy}>
          Start reviewing
        </Button>
        <p className="mt-3 text-center text-xs text-muted">Your approval is recorded with your name, email and the time.</p>
      </form>
    </main>
  );
}
