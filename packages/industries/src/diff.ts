import { buildFormTemplate } from "./index";
import type { AnswerValue, Answers, FieldDef } from "./types";

/** One field that differs between two versions of the client's content. */
export interface ContentChange {
  fieldId: string;
  label: string;
  /** Plain-text before/after, shortened for prompts and the UI. */
  before: string;
  after: string;
  /** Files (photos, logo) changed: the text values describe them only roughly. */
  files: boolean;
}

const isUpload = (v: unknown) => Array.isArray(v) && v.some((x) => x && typeof x === "object" && "assetId" in (x as object));

/** A readable one-line version of an answer (for prompts, history and the UI). */
export function answerText(f: FieldDef | undefined, v: AnswerValue | undefined, max = 300): string {
  const cut = (s: string) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  if (v === undefined || v === null || v === "") return "(empty)";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string" || typeof v === "number") return cut(f?.options?.find((o) => o.value === v)?.label ?? String(v));
  if (isUpload(v)) return `${(v as unknown[]).length} file(s): ${(v as { name?: string }[]).map((x) => x.name ?? "file").join(", ")}`;
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === "string")) return cut((v as string[]).map((x) => f?.options?.find((o) => o.value === x)?.label ?? x).join(", ") || "(empty)");
    return cut(
      (v as Record<string, unknown>[])
        .map((row) => Object.values(row).filter((x) => typeof x === "string" || typeof x === "number").join(" – "))
        .join("; ") || "(empty)",
    );
  }
  if (typeof v === "object" && "value" in v && typeof (v as { value: unknown }).value === "string") {
    const o = v as { value: string; aiWrite?: boolean };
    return o.value ? cut(o.value) : o.aiWrite ? "(AI writes this)" : "(empty)";
  }
  return cut(JSON.stringify(v));
}

/** Fields whose answer differs between two versions (in form order, unknown keys last). */
export function contentChanges(before: Answers, after: Answers): ContentChange[] {
  const industry = typeof after["business.industry"] === "string" ? (after["business.industry"] as string) : null;
  const fields = buildFormTemplate(industry).steps.flatMap((s) => s.fields);
  const byId = new Map(fields.map((f) => [f.id, f]));
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const order = [...fields.map((f) => f.id).filter((id) => keys.has(id)), ...[...keys].filter((k) => !byId.has(k))];
  const out: ContentChange[] = [];
  for (const id of order) {
    const a = before[id] ?? null;
    const b = after[id] ?? null;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const f = byId.get(id);
    out.push({ fieldId: id, label: f?.label ?? id, before: answerText(f, a ?? undefined), after: answerText(f, b ?? undefined), files: isUpload(a) || isUpload(b) });
  }
  return out;
}
