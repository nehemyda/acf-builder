/**
 * Zod (Design Spec) → ACF field definitions and values.
 * Naming rule: camelCase spec keys → snake_case ACF names.
 * Field keys are stable: field_acfb_{scope}_{path} (re-builds never lose content).
 * docs/04-design-spec-and-sections.md §4
 */
import { z } from "zod";

export interface JsonSchema {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: (string | number)[];
  const?: unknown;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
  anyOf?: JsonSchema[];
}

export interface AcfField {
  key: string;
  label: string;
  name: string;
  type: string;
  [k: string]: unknown;
}

export const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
export const human = (s: string) => {
  const t = snake(s).replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function toJson(schema: z.ZodType): JsonSchema {
  return z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonSchema;
}

function unwrap(js: JsonSchema): JsonSchema {
  if (js.anyOf) return js.anyOf.find((x) => x.type !== "null") ?? js;
  return js;
}

export function isImageRef(js: JsonSchema) {
  const p = unwrap(js).properties;
  return Boolean(p && "alt" in p && "query" in p && "assetId" in p);
}
export function isCta(js: JsonSchema) {
  const p = unwrap(js).properties;
  return Boolean(p && Object.keys(p).sort().join(",") === "label,url");
}

const isColor = (js: JsonSchema) => js.type === "string" && js.pattern === "^#[0-9a-fA-F]{6}$";

/** Builds ACF sub fields for an object schema. */
export function fieldsFor(obj: JsonSchema, keyPrefix: string): AcfField[] {
  const out: AcfField[] = [];
  for (const [prop, raw] of Object.entries(unwrap(obj).properties ?? {})) {
    out.push(...fieldFor(prop, raw, keyPrefix));
  }
  return out;
}

function fieldFor(prop: string, raw: JsonSchema, keyPrefix: string): AcfField[] {
  const js = unwrap(raw);
  const name = snake(prop);
  const key = `${keyPrefix}_${name}`;
  const label = human(prop);
  const base = { key, label, name };

  if (isImageRef(js)) {
    return [
      { ...base, type: "image", return_format: "id", preview_size: "medium", library: "all" },
      { key: `${key}_query`, label: `${label} — placeholder text`, name: `${name}_query`, type: "text", instructions: "Shown on the placeholder until an image is uploaded." },
    ];
  }
  if (isCta(js)) {
    return [
      {
        ...base,
        type: "group",
        layout: "row",
        sub_fields: [
          { key: `${key}_label`, label: "Label", name: "label", type: "text" },
          { key: `${key}_url`, label: "Link", name: "url", type: "text", instructions: "Page like /contact, or a full URL, tel: or mailto: link." },
        ],
      },
    ];
  }
  if (js.type === "object") return [{ ...base, type: "group", layout: "block", sub_fields: fieldsFor(js, key) }];
  if (js.type === "array" && js.items) {
    const items = unwrap(js.items);
    let sub: AcfField[];
    if (isImageRef(items)) sub = fieldFor("image", items, key);
    else if (items.type === "object") sub = fieldsFor(items, key);
    else sub = [{ key: `${key}_value`, label: "Value", name: "value", type: "text" }];
    return [
      {
        ...base,
        type: "repeater",
        layout: sub.length > 2 ? "block" : "table",
        button_label: `Add ${label.toLowerCase().replace(/s$/, "")}`,
        min: js.minItems ?? 0,
        max: js.maxItems ?? 0,
        sub_fields: sub,
      },
    ];
  }
  if (js.enum) return [{ ...base, type: "select", choices: Object.fromEntries(js.enum.map((v) => [String(v), human(String(v))])), return_format: "value", ui: 0 }];
  if (isColor(js)) return [{ ...base, type: "color_picker", return_format: "string" }];
  if (js.type === "boolean") return [{ ...base, type: "true_false", ui: 1 }];
  if (js.type === "number" || js.type === "integer") return [{ ...base, type: "number", min: js.minimum ?? "", max: js.maximum ?? "" }];
  const long = (js.maxLength ?? 0) > 200;
  return [{ ...base, type: long ? "textarea" : "text", ...(js.maxLength ? { maxlength: js.maxLength } : {}), ...(long ? { rows: 4, new_lines: "" } : {}) }];
}

/* ---------- Values: spec → ACF (by field name) ---------- */

export type MediaMap = Record<string, number>;

/** Converts a spec value to the shape ACF's update_field() expects (names, not keys). */
export function toAcf(value: unknown, raw: JsonSchema, media: MediaMap): unknown {
  const js = unwrap(raw);
  if (value === undefined || value === null) return js.type === "array" ? [] : "";
  if (js.type === "object" && !isImageRef(js) && value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [prop, sub] of Object.entries(js.properties ?? {})) {
      const v = (value as Record<string, unknown>)[prop];
      const name = snake(prop);
      if (isImageRef(sub)) Object.assign(out, imageValues(name, v as ImgVal | undefined, media));
      else out[name] = toAcf(v, sub, media);
    }
    return out;
  }
  if (js.type === "array" && Array.isArray(value)) {
    const items = unwrap(js.items ?? {});
    if (isImageRef(items)) return value.map((v) => imageValues("image", v as ImgVal, media));
    if (items.type === "object") return value.map((v) => toAcf(v, items, media));
    return value.map((v) => ({ value: v }));
  }
  return value;
}

type ImgVal = { assetId?: string; query?: string; alt?: string };
function imageValues(name: string, v: ImgVal | undefined, media: MediaMap) {
  return {
    [name]: v?.assetId && media[v.assetId] ? media[v.assetId] : "",
    [`${name}_query`]: v?.query ?? v?.alt ?? "",
  };
}
