"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button, Card, Input, Label } from "@/components/ui";

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <Card className="p-6">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const pw = String(fd.get("password"));
          if (pw !== String(fd.get("confirm"))) return setError("The passwords don't match.");
          setPending(true);
          setError(null);
          const { error } = await authClient.resetPassword({ newPassword: pw, token });
          setPending(false);
          if (error) return setError(error.message ?? "Could not set the password");
          router.push("/login?next=/portal&set=1");
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="password">New password</Label>
          <Input id="password" name="password" type="password" minLength={10} autoComplete="new-password" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Repeat password</Label>
          <Input id="confirm" name="confirm" type="password" minLength={10} autoComplete="new-password" required />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Saving…" : "Set password"}
        </Button>
      </form>
    </Card>
  );
}
