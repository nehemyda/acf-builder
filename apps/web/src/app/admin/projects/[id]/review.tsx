"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Pause, Play, X, XCircle } from "lucide-react";
import { buildFormTemplate, type Answers } from "@acfb/industries";
import { isAdmin, type ProjectStatus, type Role } from "@acfb/shared";
import { AnswersView } from "@/components/cc-form/answers-view";
import { Button, Card, Textarea } from "@/components/ui";
import { reviewForm, staffTransition } from "../../actions";

/** Status actions that don't need the answers (start review, hold, resume, cancel). */
export function ProjectActions({ projectId, status, role }: { projectId: string; status: ProjectStatus; role: Role }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<"on_hold" | "cancelled" | null>(null);

  const run = (to: ProjectStatus, why?: string) =>
    start(async () => {
      setError(null);
      const res = await staffTransition({ projectId, to, reason: why });
      if (!res.ok) return setError(res.error);
      setConfirm(null);
      setReason("");
      router.refresh();
    });

  const terminal = ["rejected", "cancelled", "live"].includes(status);
  const hasNote = ["submitted", "draft", "changes_requested", "approved"].includes(status) || (status === "in_review" && isAdmin(role));
  if (!hasNote && !(isAdmin(role) && !terminal)) return null; // nothing to do here (e.g. a live site)

  return (
    <Card className="space-y-3 p-5">
      <h3 className="font-semibold">Actions</h3>
      {status === "submitted" && (
        <Button className="w-full" disabled={pending} onClick={() => run("in_review")}>
          <Play size={16} /> Start review
        </Button>
      )}
      {status === "in_review" && isAdmin(role) && <p className="text-sm text-muted">Flag fields on the left, then approve or request changes below the form.</p>}
      {status === "draft" && <p className="text-sm text-muted">Waiting for the client to submit the CC form.</p>}
      {status === "changes_requested" && <p className="text-sm text-muted">Waiting for the client to update and resubmit.</p>}
      {status === "approved" && <p className="text-sm text-muted">Approved. The design is generated automatically.</p>}

      {isAdmin(role) && !terminal && (
        <div className="border-t border-border pt-3">
          {confirm ? (
            <div className="space-y-2">
              <Textarea className="min-h-16" placeholder={confirm === "cancelled" ? "Reason for cancelling (required)" : "Reason (optional)"} value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2">
                <Button size="sm" variant={confirm === "cancelled" ? "danger" : "primary"} disabled={pending} onClick={() => run(confirm, reason)}>
                  {confirm === "cancelled" ? "Cancel project" : "Put on hold"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                  Back
                </Button>
              </div>
            </div>
          ) : status === "on_hold" ? (
            <div className="flex flex-wrap gap-2">
              <ResumeButton projectId={projectId} onError={setError} />
              <Button size="sm" variant="ghost" onClick={() => setConfirm("cancelled")}>
                <XCircle size={14} /> Cancel
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setConfirm("on_hold")}>
                <Pause size={14} /> Hold
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm("cancelled")}>
                <XCircle size={14} /> Cancel
              </Button>
            </div>
          )}
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </Card>
  );
}

function ResumeButton({ projectId, onError }: { projectId: string; onError: (e: string) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          // The server resolves which status to resume to.
          const res = await fetch(`/api/projects/${projectId}/resume`, { method: "POST" });
          const json = await res.json();
          if (!res.ok) return onError(json.error ?? "Resume failed");
          router.refresh();
        })
      }
    >
      <Play size={14} /> Resume
    </Button>
  );
}

/** Answers with per-field flags + Approve / Request changes / Reject. */
export function ReviewWorkspace({ projectId, answers }: { projectId: string; answers: Answers }) {
  const router = useRouter();
  const [flags, setFlags] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const industry = typeof answers["business.industry"] === "string" ? (answers["business.industry"] as string) : null;
  const labels = new Map(buildFormTemplate(industry).steps.flatMap((s) => s.fields.map((f) => [f.id, f.label] as const)));
  const flagCount = Object.keys(flags).length;

  const decide = (decision: "approved" | "changes_requested" | "rejected") =>
    start(async () => {
      setError(null);
      const res = await reviewForm({
        projectId,
        decision,
        summary: summary || undefined,
        flags: decision === "changes_requested" ? Object.entries(flags).map(([fieldId, note]) => ({ fieldId, label: labels.get(fieldId) ?? fieldId, note })) : [],
      });
      if (!res.ok) return setError(res.error);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <AnswersView
        answers={answers}
        flags={flags}
        onFlag={(id, note) =>
          setFlags((prev) => {
            const next = { ...prev };
            if (note === null) delete next[id];
            else next[id] = note;
            return next;
          })
        }
      />
      <Card className="sticky bottom-4 space-y-3 p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Decision</h3>
          {flagCount > 0 && <span className="text-sm text-warning">{flagCount} field{flagCount > 1 ? "s" : ""} flagged</span>}
        </div>
        <Textarea className="min-h-16" placeholder="Note to the client (required to reject; optional otherwise)" value={summary} onChange={(e) => setSummary(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || flagCount > 0} onClick={() => decide("approved")} title={flagCount > 0 ? "Remove flags to approve" : undefined}>
            <Check size={16} /> Approve
          </Button>
          <Button variant="secondary" disabled={pending} onClick={() => decide("changes_requested")}>
            Request changes{flagCount > 0 ? ` (${flagCount})` : ""}
          </Button>
          <Button variant="ghost" className="text-danger" disabled={pending} onClick={() => decide("rejected")}>
            <X size={16} /> Reject
          </Button>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
      </Card>
    </div>
  );
}
