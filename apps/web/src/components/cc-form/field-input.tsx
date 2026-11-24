"use client";

import { useRef, useState } from "react";
import { FileText, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { getIndustry, type AnswerValue, type FieldDef } from "@acfb/industries";
import { Button, Input, inputClass, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface UploadRef {
  assetId: string;
  name: string;
  mime?: string;
  tag?: string;
}

type Row = Record<string, unknown>;

const DAYS = [
  ["mon", "Monday"],
  ["tue", "Tuesday"],
  ["wed", "Wednesday"],
  ["thu", "Thursday"],
  ["fri", "Friday"],
  ["sat", "Saturday"],
  ["sun", "Sunday"],
] as const;

/** Long-text values may be stored as { value, aiWrite }. */
function textOf(v: AnswerValue | undefined): string {
  if (v && typeof v === "object" && !Array.isArray(v) && "value" in v) return String((v as { value: unknown }).value ?? "");
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}
function aiOf(v: AnswerValue | undefined): boolean {
  return Boolean(v && typeof v === "object" && !Array.isArray(v) && "aiWrite" in v && (v as { aiWrite: boolean }).aiWrite);
}

export function AiToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition-colors cursor-pointer",
        on ? "border-primary/30 bg-primary-soft text-primary" : "border-border text-muted hover:text-foreground",
      )}
    >
      <Sparkles size={12} /> {on ? "AI will write this" : "Write it for me"}
    </button>
  );
}

async function uploadFile(projectId: string, file: File, tag?: string): Promise<UploadRef> {
  const fd = new FormData();
  fd.append("file", file);
  if (tag) fd.append("tag", tag);
  const res = await fetch(`/api/projects/${projectId}/assets`, { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Upload failed");
  return { assetId: json.id, name: json.name, mime: json.mime, tag };
}

export function AssetThumb({ a, onRemove }: { a: UploadRef; onRemove?: () => void }) {
  const isImage = (a.mime ?? "").startsWith("image/") || /\.(png|jpe?g|webp|gif|svg)$/i.test(a.name);
  return (
    <div className="group relative w-28">
      <a href={`/api/assets/${a.assetId}`} target="_blank" rel="noreferrer" className="block">
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/assets/${a.assetId}`} alt={a.name} className="h-20 w-28 rounded-lg border border-border object-cover bg-background" />
        ) : (
          <div className="grid h-20 w-28 place-items-center rounded-lg border border-border bg-background text-muted">
            <FileText size={22} />
          </div>
        )}
      </a>
      <div className="mt-1 truncate text-xs text-muted" title={a.name}>
        {a.tag ? `${a.tag} · ` : ""}
        {a.name}
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute right-1 top-1 hidden rounded-md bg-surface/90 p-1 text-danger shadow group-hover:block cursor-pointer"
          aria-label={`Remove ${a.name}`}
        >
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );
}

function UploadButton({
  projectId,
  accept,
  multiple,
  tag,
  onUploaded,
}: {
  projectId: string;
  accept?: string;
  multiple?: boolean;
  tag?: string;
  onUploaded: (refs: UploadRef[]) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <input
        ref={ref}
        type="file"
        className="hidden"
        accept={accept}
        multiple={multiple}
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          if (!files.length) return;
          setBusy(true);
          setErr(null);
          try {
            const out: UploadRef[] = [];
            for (const f of files) out.push(await uploadFile(projectId, f, tag));
            onUploaded(out);
          } catch (x) {
            setErr((x as Error).message);
          } finally {
            setBusy(false);
            if (ref.current) ref.current.value = "";
          }
        }}
      />
      <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => ref.current?.click()}>
        <Upload size={14} /> {busy ? "Uploading…" : multiple ? "Upload files" : "Upload file"}
      </Button>
      {err && <p className="mt-1 text-xs text-danger">{err}</p>}
    </div>
  );
}

/** Simple inputs used both at top level and inside repeater rows. */
function SimpleInput({ field, value, onChange }: { field: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const str = typeof value === "string" || typeof value === "number" ? String(value) : "";
  switch (field.type) {
    case "textarea":
      return <Textarea value={str} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case "number":
      return (
        <Input
          type="number"
          value={str}
          min={field.min}
          max={field.max}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      );
    case "select":
      return (
        <select className={cn(inputClass, "h-10")} value={str} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Choose…</option>
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    default:
      return (
        <Input
          type={field.type === "email" ? "email" : field.type === "url" ? "url" : field.type === "phone" ? "tel" : "text"}
          value={str}
          maxLength={field.type === "text" ? field.max : undefined}
          placeholder={field.placeholder ?? (field.type === "url" ? "https://" : undefined)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

export function FieldInput({
  field,
  value,
  onChange,
  projectId,
  industry,
}: {
  field: FieldDef;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
  projectId: string;
  industry: string | null;
}) {
  switch (field.type) {
    case "text":
    case "textarea": {
      if (!field.aiWrite) return <SimpleInput field={field} value={value} onChange={(v) => onChange(v as AnswerValue)} />;
      const ai = aiOf(value);
      const text = textOf(value);
      return (
        <div className="space-y-2">
          <SimpleInput field={field} value={text} onChange={(v) => onChange({ value: String(v ?? ""), aiWrite: ai })} />
          <AiToggle on={ai} onChange={(on) => onChange({ value: text, aiWrite: on })} />
        </div>
      );
    }

    case "email":
    case "phone":
    case "url":
    case "number":
    case "select":
      return <SimpleInput field={field} value={value} onChange={(v) => onChange(v as AnswerValue)} />;

    case "multiselect": {
      const sel = Array.isArray(value) ? (value as string[]) : [];
      const max = field.max ?? Infinity;
      return (
        <div className="flex flex-wrap gap-2">
          {field.options?.map((o) => {
            const on = sel.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                disabled={!on && sel.length >= max}
                onClick={() => onChange(on ? sel.filter((s) => s !== o.value) : [...sel, o.value])}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                  on ? "border-primary bg-primary text-white" : "border-border bg-surface hover:border-primary/50",
                )}
              >
                {o.label}
              </button>
            );
          })}
          {field.max && <span className="self-center text-xs text-muted">Pick up to {field.max}</span>}
        </div>
      );
    }

    case "yesno":
      return (
        <div className="flex gap-2">
          {[true, false].map((b) => (
            <button
              key={String(b)}
              type="button"
              onClick={() => onChange(value === b ? null : b)}
              className={cn(
                "w-20 rounded-lg border px-3 py-1.5 text-sm cursor-pointer",
                value === b ? "border-primary bg-primary text-white" : "border-border bg-surface hover:border-primary/50",
              )}
            >
              {b ? "Yes" : "No"}
            </button>
          ))}
        </div>
      );

    case "colors": {
      const colors = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="flex flex-wrap items-center gap-3">
          {colors.map((c, i) => (
            <div key={i} className="flex items-center gap-1 rounded-lg border border-border bg-surface p-1 pr-2">
              <input
                type="color"
                value={c}
                onChange={(e) => onChange(colors.map((x, j) => (j === i ? e.target.value : x)))}
                className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent"
              />
              <span className="font-mono text-xs">{c}</span>
              <button type="button" className="ml-1 text-muted hover:text-danger cursor-pointer" onClick={() => onChange(colors.filter((_, j) => j !== i))} aria-label="Remove color">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {colors.length < (field.max ?? 3) && (
            <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...colors, "#2b4eff"])}>
              <Plus size={14} /> Add color
            </Button>
          )}
        </div>
      );
    }

    case "upload": {
      const a = value && typeof value === "object" && !Array.isArray(value) && "assetId" in value ? (value as unknown as UploadRef) : null;
      return a ? (
        <AssetThumb a={a} onRemove={() => onChange(null)} />
      ) : (
        <UploadButton projectId={projectId} accept={field.accept} onUploaded={([r]) => r && onChange(r as unknown as AnswerValue)} />
      );
    }

    case "uploads": {
      const list = Array.isArray(value) ? (value as unknown as UploadRef[]) : [];
      return <UploadsInput field={field} list={list} projectId={projectId} onChange={(l) => onChange(l as unknown as AnswerValue)} />;
    }

    case "list": {
      const items = Array.isArray(value) ? (value as string[]) : [];
      return <ListInput items={items} max={field.max} min={field.min} onChange={(l) => onChange(l)} />;
    }

    case "hours": {
      const h = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, { open?: string; close?: string; closed?: boolean }>;
      const set = (day: string, patch: Partial<{ open: string; close: string; closed: boolean }>) =>
        onChange({ ...h, [day]: { open: "09:00", close: "17:00", ...h[day], ...patch } } as AnswerValue);
      return (
        <div className="divide-y divide-border rounded-lg border border-border bg-surface">
          {DAYS.map(([key, label]) => {
            const d = h[key];
            return (
              <div key={key} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <span className="w-24 font-medium">{label}</span>
                <label className="flex items-center gap-1.5 text-muted">
                  <input type="checkbox" checked={Boolean(d?.closed)} onChange={(e) => set(key, { closed: e.target.checked })} /> Closed
                </label>
                {!d?.closed && (
                  <>
                    <input type="time" className={cn(inputClass, "h-8 w-32")} value={d?.open ?? ""} onChange={(e) => set(key, { open: e.target.value })} />
                    <span className="text-muted">to</span>
                    <input type="time" className={cn(inputClass, "h-8 w-32")} value={d?.close ?? ""} onChange={(e) => set(key, { close: e.target.value })} />
                  </>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    case "repeater": {
      const rows = Array.isArray(value) ? (value as Row[]) : [];
      return <RepeaterInput field={field} rows={rows} onChange={(r) => onChange(r as AnswerValue)} />;
    }

    case "pages": {
      const ind = getIndustry(industry);
      if (!ind) return <p className="text-sm text-muted">Choose your industry in step 1 to see recommended pages.</p>;
      const sel = Array.isArray(value) ? (value as string[]) : [];
      const max = field.max ?? 8;
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {ind.pages.map((pg) => {
            const on = sel.includes(pg.slug);
            return (
              <label
                key={pg.slug}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg border bg-surface px-3 py-2.5 text-sm",
                  on ? "border-primary ring-1 ring-primary/20" : "border-border",
                  !on && sel.length >= max && "opacity-50",
                )}
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={(!on && sel.length >= max) || pg.slug === "home"}
                  onChange={() => onChange(on ? sel.filter((s) => s !== pg.slug) : [...sel, pg.slug])}
                />
                <span className="font-medium">{pg.label}</span>
                {pg.recommended && <span className="ml-auto text-xs text-primary">Recommended</span>}
              </label>
            );
          })}
          <p className="text-xs text-muted sm:col-span-2">
            {sel.length} of max {max} pages selected. Home is always included.
          </p>
        </div>
      );
    }
  }
}

function ListInput({ items, max, min, onChange }: { items: string[]; max?: number; min?: number; onChange: (l: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    onChange([...items, v]);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input value={it} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
          <button type="button" className="p-2 text-muted hover:text-danger cursor-pointer" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove">
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {(max === undefined || items.length < max) && (
        <div className="flex gap-2">
          <Input
            value={draft}
            placeholder="Type and press Enter"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <Button type="button" variant="secondary" onClick={add}>
            Add
          </Button>
        </div>
      )}
      {min ? <p className="text-xs text-muted">Add at least {min}.</p> : null}
    </div>
  );
}

function UploadsInput({ field, list, projectId, onChange }: { field: FieldDef; list: UploadRef[]; projectId: string; onChange: (l: UploadRef[]) => void }) {
  const [tag, setTag] = useState(field.tags?.[0]?.label);
  return (
    <div className="space-y-3">
      {list.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {list.map((a, i) => (
            <AssetThumb key={a.assetId} a={a} onRemove={() => onChange(list.filter((_, j) => j !== i))} />
          ))}
        </div>
      )}
      {list.length < (field.max ?? 30) && (
        <div className="flex flex-wrap items-center gap-2">
          {field.tags && (
            <select className={cn(inputClass, "h-8 w-auto")} value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Photo type">
              {field.tags.map((t) => (
                <option key={t.value}>{t.label}</option>
              ))}
            </select>
          )}
          <UploadButton projectId={projectId} accept={field.accept} multiple tag={field.tags ? tag : undefined} onUploaded={(refs) => onChange([...list, ...refs])} />
        </div>
      )}
    </div>
  );
}

function RepeaterInput({ field, rows, onChange }: { field: FieldDef; rows: Row[]; onChange: (r: Row[]) => void }) {
  const sub = field.itemFields ?? [];
  const setCell = (i: number, key: string, v: unknown) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <div className="space-y-3">
      {rows.map((row, i) => (
        <div key={i} className="rounded-lg border border-border bg-background/60 p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted">
            <span>#{i + 1}</span>
            <button type="button" className="text-muted hover:text-danger cursor-pointer" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove row">
              <Trash2 size={14} />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {sub.map((sf) => (
              <div key={sf.id} className={cn("space-y-1", sf.type === "textarea" && "sm:col-span-2")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">
                    {sf.label}
                    {sf.required && <span className="text-danger"> *</span>}
                  </span>
                  {sf.aiWrite && <AiToggle on={Boolean(row[`${sf.id}AiWrite`])} onChange={(on) => setCell(i, `${sf.id}AiWrite`, on)} />}
                </div>
                <SimpleInput field={sf} value={row[sf.id]} onChange={(v) => setCell(i, sf.id, v)} />
              </div>
            ))}
          </div>
        </div>
      ))}
      {rows.length < (field.max ?? 50) && (
        <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...rows, {}])}>
          <Plus size={14} /> Add {field.label.toLowerCase().replace(/s$/, "")}
        </Button>
      )}
    </div>
  );
}
