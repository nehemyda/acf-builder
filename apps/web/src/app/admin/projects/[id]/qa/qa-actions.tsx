"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Play, RefreshCw } from "lucide-react";
import type { ProjectStatus } from "@acfb/shared";
import { staffTransition } from "@/app/admin/actions";
import { Button, Card } from "@/components/ui";

export function QaActions({ projectId, status, running }: { projectId: string; status: ProjectStatus; running: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const active = running || status === "qa" || status === "building";

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [active, router]);

  const go = (to: ProjectStatus) =>
    start(async () => {
      setError(null);
      const r = await staffTransition({ projectId, to });
      if (!r.ok) setError(r.error);
      router.refresh();
    });

  return (
    <Card className="space-y-2 p-5">
      <h3 className="font-semibold">Actions</h3>
      {active && <p className="text-sm text-muted">QA is running — this page updates by itself.</p>}
      {status === "qa_failed" && (
        <>
          <Button className="w-full" disabled={busy} onClick={() => go("qa")}>
            <Play size={16} /> Re-run QA
          </Button>
          <Button className="w-full" variant="secondary" disabled={busy} onClick={() => go("building")}>
            <RefreshCw size={16} /> Rebuild site, then QA
          </Button>
          <p className="text-xs text-muted">Or fix issues with the AI agent on the project page, then re-run QA.</p>
        </>
      )}
      {status === "ready_for_launch" && <p className="text-sm text-success">All checks passed — ready for launch.</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
    </Card>
  );
}
