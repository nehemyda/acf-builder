"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, CircleAlert, Loader2 } from "lucide-react";
import {
  buildFormTemplate,
  computeCompleteness,
  defaultPages,
  canSubmit,
  isFieldVisible,
  type AnswerValue,
  type Answers,
} from "@acfb/industries";
import type { FieldReviewNote } from "@acfb/db/schema";
import { saveDraft, saveStaffContentEdit, submitForm } from "@/app/portal/actions";
import { guestSaveDraft, guestSubmit } from "@/app/start/[org]/actions";
import { Button, Card, ProgressBar } from "@/components/ui";
import { cn } from "@/lib/utils";
import { FieldInput } from "./field-input";

type SaveState = "idle" | "saving" | "saved" | "error";

export function CCFormWizard({
  projectId,
  initialAnswers,
  reviewNotes,
  mode = "client",
}: {
  projectId: string;
  initialAnswers: Answers;
  reviewNotes: FieldReviewNote[];
  /** "staff": edit after submission from the dashboard — no autosave; "Save changes" makes a new version.
   *  "guest": the public form (/start/<agency>) — no account yet; access via the signed intake cookie. */
  mode?: "client" | "staff" | "guest";
}) {
  const staffMode = mode === "staff";
  const guest = mode === "guest";
  const save_ = guest ? guestSaveDraft : saveDraft;
  const [unsaved, setUnsaved] = useState(false);
  const [staffSaved, setStaffSaved] = useState<{ version: number; changed: string[] } | null>(null);
  const [staffSaving, startStaffSave] = useTransition();
  const router = useRouter();
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [stepIdx, setStepIdx] = useState(0);
  const [save, setSave] = useState<SaveState>("idle");
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [submitting, startSubmit] = useTransition();
  const dirty = useRef(false);

  const industry = typeof answers["business.industry"] === "string" ? (answers["business.industry"] as string) : null;
  const template = useMemo(() => buildFormTemplate(industry), [industry]);
  const completeness = useMemo(() => computeCompleteness(template, answers), [template, answers]);
  const notesByField = useMemo(() => new Map(reviewNotes.map((n) => [n.fieldId, n])), [reviewNotes]);
  const isReviewStep = stepIdx === template.steps.length;
  const step = template.steps[stepIdx];

  // Debounced autosave (docs/03 §1).
  useEffect(() => {
    if (!dirty.current || staffMode) return;
    setSave("saving");
    const t = setTimeout(async () => {
      const res = await save_(projectId, answers);
      if (res.ok) {
        setSave("saved");
        setSaveErr(null);
      } else {
        setSave("error");
        setSaveErr(res.error);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [answers, projectId, staffMode, save_]);

  // Staff mode: warn before leaving with unsaved edits.
  useEffect(() => {
    if (!staffMode || !unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [staffMode, unsaved]);

  // Ctrl/Cmd+S saves (staff mode).
  const saveRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!staffMode) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [staffMode]);

  const staffSave = () =>
    startStaffSave(async () => {
      setSubmitErr(null);
      const r = await saveStaffContentEdit(projectId, answers);
      if (!r.ok) return setSubmitErr(r.error);
      setUnsaved(false);
      setStaffSaved({ version: r.version, changed: r.changed });
      router.refresh();
    });

  const set = (id: string, v: AnswerValue) => {
    dirty.current = true;
    if (staffMode) {
      setUnsaved(true);
      setStaffSaved(null);
    }
    setAnswers((prev) => {
      const next = { ...prev, [id]: v };
      // Picking an industry pre-selects its recommended pages.
      if (id === "business.industry" && typeof v === "string" && v && !Array.isArray(prev["pages.selected"])) {
        next["pages.selected"] = defaultPages(v);
      }
      return next;
    });
  };

  const goto = (i: number) => {
    setStepIdx(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    saveRef.current = () => {
      if (unsaved && !staffSaving) staffSave();
    };
  });

  return (
    <>
    {staffMode && (
      // Always-visible save bar (sticks under the app header while scrolling).
      <div className="sticky top-[57px] z-10 -mx-4 mb-4 border-b border-border bg-surface/95 px-4 py-2.5 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            {staffSaving ? (
              <span className="flex items-center gap-1.5 text-muted">
                <Loader2 size={14} className="animate-spin" /> Saving…
              </span>
            ) : unsaved ? (
              <span className="flex items-center gap-1.5 font-medium text-warning">
                <span className="h-2 w-2 rounded-full bg-warning" /> Unsaved changes
              </span>
            ) : staffSaved ? (
              <span className="flex items-center gap-1.5 text-success">
                <Check size={14} /> Saved as version {staffSaved.version}
                {staffSaved.changed.length ? ` · ${staffSaved.changed.length} field${staffSaved.changed.length === 1 ? "" : "s"} changed` : " · nothing changed"}
              </span>
            ) : (
              <span className="text-muted">No changes yet</span>
            )}
            {submitErr && <span className="truncate text-danger">{submitErr}</span>}
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-muted sm:inline">⌘S / Ctrl+S</span>
            <Button size="sm" disabled={staffSaving || !unsaved} onClick={staffSave}>
              {staffSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save changes
            </Button>
          </div>
        </div>
      </div>
    )}
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      {/* Step list */}
      <aside className={cn("lg:sticky lg:self-start", staffMode ? "lg:top-32" : "lg:top-20")}>
        <Card className="p-4">
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="font-medium">Completeness</span>
            <span className="font-semibold">{completeness.score}%</span>
          </div>
          <ProgressBar value={completeness.score} />
          <div className={cn("mt-2 flex h-4 items-center gap-1 text-xs text-muted", staffMode && "hidden")}>
            {save === "saving" && (
              <>
                <Loader2 size={12} className="animate-spin" /> Saving…
              </>
            )}
            {save === "saved" && (
              <>
                <Check size={12} className="text-success" /> All changes saved
              </>
            )}
            {save === "error" && <span className="text-danger">{saveErr ?? "Save failed"}</span>}
          </div>
          <ol className="mt-4 space-y-1">
            {template.steps.map((s, i) => {
              const pct = completeness.byStep[s.id] ?? 0;
              const flagged = s.fields.some((f) => notesByField.has(f.id));
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => goto(i)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm cursor-pointer",
                      i === stepIdx ? "bg-primary-soft text-primary font-medium" : "hover:bg-background",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px]",
                        pct === 100 ? "border-success bg-success text-white" : "border-border",
                      )}
                    >
                      {pct === 100 ? <Check size={11} /> : i + 1}
                    </span>
                    <span className="truncate">{s.title}</span>
                    {flagged && <CircleAlert size={14} className="ml-auto shrink-0 text-warning" />}
                  </button>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => goto(template.steps.length)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm cursor-pointer",
                  isReviewStep ? "bg-primary-soft text-primary font-medium" : "hover:bg-background",
                )}
              >
                <span className="grid h-5 w-5 place-items-center rounded-full border border-border text-[10px]">✓</span>
                {staffMode ? "Review & save" : "Review & submit"}
              </button>
            </li>
          </ol>
        </Card>
      </aside>

      {/* Step body */}
      <div className="space-y-6">
        {reviewNotes.length > 0 && (
          <Card className="border-warning/30 bg-warning/5 p-4 text-sm">
            <div className="flex items-center gap-2 font-medium text-warning">
              <AlertTriangle size={16} /> Our team asked for a few changes
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              {reviewNotes.map((n) => (
                <li key={n.fieldId}>
                  <span className="font-medium">{n.label}:</span> {n.note}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {!isReviewStep && step ? (
          <Card className="p-6">
            <h2 className="text-lg font-semibold">{step.title}</h2>
            {step.description && <p className="mt-1 text-sm text-muted">{step.description}</p>}
            <div className="mt-6 space-y-6">
              {step.fields.length === 0 && <p className="text-sm text-muted">Nothing to fill in here yet.</p>}
              {step.fields
                .filter((f) => isFieldVisible(f, answers))
                .map((f) => {
                  const note = notesByField.get(f.id);
                  return (
                    <div key={f.id} className={cn("space-y-2", note && "rounded-lg border border-warning/40 bg-warning/5 p-3")}>
                      <div>
                        <div className="text-sm font-medium">
                          {f.label}
                          {f.required && <span className="text-danger"> *</span>}
                        </div>
                        {f.help && <div className="text-xs text-muted">{f.help}</div>}
                        {note && <div className="mt-1 text-xs font-medium text-warning">Requested change: {note.note}</div>}
                      </div>
                      <FieldInput field={f} value={answers[f.id]} onChange={(v) => set(f.id, v)} projectId={projectId} industry={industry} />
                    </div>
                  );
                })}
            </div>
          </Card>
        ) : (
          <Card className="p-6">
            <h2 className="text-lg font-semibold">{staffMode ? "Review & save" : "Review & submit"}</h2>
            <p className="mt-1 text-sm text-muted">
              Your form is <strong>{completeness.score}%</strong> complete. You can submit once every required field (<span className="text-danger">*</span>) is filled
              in — but the more you add, the better your site.
            </p>
            {completeness.missingRequired.length > 0 ? (
              <div className="mt-4">
                <div className="text-sm font-medium">Still missing (required):</div>
                <ul className="mt-2 space-y-1 text-sm">
                  {completeness.missingRequired.map((m) => (
                    <li key={m.fieldId}>
                      <button
                        type="button"
                        className="text-primary hover:underline cursor-pointer"
                        onClick={() => goto(template.steps.findIndex((s) => s.id === m.stepId))}
                      >
                        {m.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-4 flex items-center gap-2 text-sm text-success">
                <Check size={16} /> All required fields are filled in.
              </p>
            )}
            {submitErr && <p className="mt-4 text-sm text-danger">{submitErr}</p>}
            {staffMode ? (
              <div className="mt-6 space-y-3">
                <Button disabled={staffSaving || !unsaved} onClick={staffSave}>
                  {staffSaving ? "Saving…" : "Save changes"}
                </Button>
                {staffSaved && staffSaved.changed.length > 0 && (
                  <p className="text-sm text-success">
                    Saved as version {staffSaved.version}: {staffSaved.changed.slice(0, 8).join(", ")}
                    {staffSaved.changed.length > 8 ? ` and ${staffSaved.changed.length - 8} more` : ""}.
                  </p>
                )}
                <p className="text-xs text-muted">
                  Saving keeps the project where it is. To put the changes on the existing design or WordPress site, use{" "}
                  <a href={`/admin/projects/${projectId}`} className="font-medium text-primary hover:underline">
                    Apply with AI
                  </a>{" "}
                  on the project page.
                </p>
              </div>
            ) : (
            <Button
              className="mt-6"
              disabled={submitting || !canSubmit(completeness) || save === "saving"}
              onClick={() =>
                startSubmit(async () => {
                  setSubmitErr(null);
                  // Make sure the latest answers are saved before freezing them.
                  const saved = await save_(projectId, answers);
                  if (!saved.ok) return setSubmitErr(saved.error);
                  if (guest) {
                    const g = await guestSubmit(projectId);
                    if (!g.ok) return setSubmitErr(g.error);
                    return router.push(g.next);
                  }
                  const res = await submitForm(projectId);
                  if (res && !res.ok) return setSubmitErr(res.error);
                  router.refresh();
                })
              }
            >
              {submitting ? "Submitting…" : "Submit for review"}
            </Button>
            )}
          </Card>
        )}

        <div className="flex justify-between">
          <Button variant="secondary" disabled={stepIdx === 0} onClick={() => goto(stepIdx - 1)}>
            <ChevronLeft size={16} /> Back
          </Button>
          {!isReviewStep && (
            <Button onClick={() => goto(stepIdx + 1)}>
              Next <ChevronRight size={16} />
            </Button>
          )}
        </div>
      </div>
    </div>
    </>
  );
}
