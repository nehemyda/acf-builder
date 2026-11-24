"use client";

import { Flag, Sparkles } from "lucide-react";
import { buildFormTemplate, getIndustry, isFieldVisible, isFilled, type AnswerValue, type Answers, type FieldDef } from "@acfb/industries";
import { Card, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";
import { AssetThumb, type UploadRef } from "./field-input";

function optLabel(f: FieldDef, v: string) {
  return f.options?.find((o) => o.value === v)?.label ?? v;
}

function AiTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary">
      <Sparkles size={11} /> AI will write
    </span>
  );
}

function Value({ f, v, industry }: { f: FieldDef; v: AnswerValue | undefined; industry: string | null }) {
  if (!isFilled(f, v)) return <span className="text-sm text-muted italic">Not provided</span>;
  const val = v as AnswerValue;

  if (typeof val === "object" && val && !Array.isArray(val) && "aiWrite" in val) {
    const o = val as { value: string; aiWrite: boolean };
    return (
      <div className="space-y-1">
        {o.value && <p className="whitespace-pre-wrap text-sm">{o.value}</p>}
        {o.aiWrite && <AiTag />}
      </div>
    );
  }
  switch (f.type) {
    case "select":
      return <span className="text-sm">{optLabel(f, String(val))}</span>;
    case "multiselect":
      return <span className="text-sm">{(val as string[]).map((x) => optLabel(f, x)).join(", ")}</span>;
    case "yesno":
      return <span className="text-sm">{val ? "Yes" : "No"}</span>;
    case "colors":
      return (
        <div className="flex gap-2">
          {(val as string[]).map((c) => (
            <span key={c} className="flex items-center gap-1 text-xs font-mono">
              <span className="h-5 w-5 rounded border border-border" style={{ background: c }} />
              {c}
            </span>
          ))}
        </div>
      );
    case "upload":
      return <AssetThumb a={val as unknown as UploadRef} />;
    case "uploads":
      return (
        <div className="flex flex-wrap gap-3">
          {(val as unknown as UploadRef[]).map((a) => (
            <AssetThumb key={a.assetId} a={a} />
          ))}
        </div>
      );
    case "list":
      return (
        <ul className="list-disc pl-5 text-sm">
          {(val as string[]).map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      );
    case "pages": {
      const ind = getIndustry(industry);
      return <span className="text-sm">{(val as string[]).map((s) => ind?.pages.find((p) => p.slug === s)?.label ?? s).join(", ")}</span>;
    }
    case "hours": {
      const h = val as Record<string, { open?: string; close?: string; closed?: boolean }>;
      return (
        <div className="grid grid-cols-[60px_1fr] gap-x-3 text-sm">
          {["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
            .filter((d) => h[d])
            .map((d) => (
              <div key={d} className="contents">
                <span className="capitalize text-muted">{d}</span>
                <span>{h[d]?.closed ? "Closed" : `${h[d]?.open ?? "?"} – ${h[d]?.close ?? "?"}`}</span>
              </div>
            ))}
        </div>
      );
    }
    case "repeater": {
      const rows = val as Record<string, unknown>[];
      const sub = f.itemFields ?? [];
      return (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="rounded-lg border border-border bg-background/60 p-3 text-sm">
              {sub.map((sf) => {
                const cell = r[sf.id];
                const ai = Boolean(r[`${sf.id}AiWrite`]);
                if ((cell === undefined || cell === null || cell === "") && !ai) return null;
                return (
                  <div key={sf.id} className="flex flex-wrap gap-2">
                    <span className="text-muted">{sf.label}:</span>
                    {cell !== undefined && cell !== null && cell !== "" && <span>{sf.type === "select" ? optLabel(sf, String(cell)) : String(cell)}</span>}
                    {ai && <AiTag />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      );
    }
    default:
      return <p className="whitespace-pre-wrap break-words text-sm">{String(val)}</p>;
  }
}

/**
 * Read-only CC form answers. With `flags` + `onFlag`, Admins can flag fields
 * and write a note per field (used for "Request changes").
 */
export function AnswersView({
  answers,
  flags,
  onFlag,
}: {
  answers: Answers;
  flags?: Record<string, string>;
  onFlag?: (fieldId: string, note: string | null) => void;
}) {
  const industry = typeof answers["business.industry"] === "string" ? (answers["business.industry"] as string) : null;
  const template = buildFormTemplate(industry);

  return (
    <div className="space-y-4">
      {template.steps.map((s) => {
        const fields = s.fields.filter((f) => isFieldVisible(f, answers));
        if (fields.length === 0) return null;
        return (
          <Card key={s.id} className="p-5">
            <h3 className="mb-4 font-semibold">{s.title}</h3>
            <dl className="space-y-4">
              {fields.map((f) => {
                const flagged = flags && f.id in flags;
                return (
                  <div key={f.id} className={cn("grid gap-1 sm:grid-cols-[200px_1fr] sm:gap-4", flagged && "rounded-lg bg-warning/5 p-2 ring-1 ring-warning/40")}>
                    <dt className="flex items-start gap-2 text-sm text-muted">
                      {onFlag && (
                        <button
                          type="button"
                          title={flagged ? "Remove flag" : "Flag for changes"}
                          onClick={() => onFlag(f.id, flagged ? null : "")}
                          className={cn("mt-0.5 cursor-pointer", flagged ? "text-warning" : "text-border hover:text-warning")}
                        >
                          <Flag size={14} fill={flagged ? "currentColor" : "none"} />
                        </button>
                      )}
                      <span>
                        {f.label}
                        {f.required && <span className="text-danger"> *</span>}
                      </span>
                    </dt>
                    <dd className="min-w-0 space-y-2">
                      <Value f={f} v={answers[f.id]} industry={industry} />
                      {flagged && onFlag && (
                        <Textarea
                          className="min-h-16"
                          placeholder="What should the client change?"
                          value={flags[f.id]}
                          onChange={(e) => onFlag(f.id, e.target.value)}
                        />
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </Card>
        );
      })}
    </div>
  );
}
