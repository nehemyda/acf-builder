/** CC form template types — see docs/03-cc-form-spec.md */

export type FieldType =
  | "text"
  | "textarea"
  | "email"
  | "phone"
  | "number"
  | "url"
  | "select"
  | "multiselect"
  | "yesno"
  | "colors"
  | "upload"
  | "uploads"
  | "list"
  | "hours"
  | "repeater"
  | "pages";

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldDef {
  /** Dotted id, e.g. "business.name". Used as the answer key. */
  id: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Allows the "Write it for me" toggle. */
  aiWrite?: boolean;
  help?: string;
  placeholder?: string;
  options?: FieldOption[];
  /** Max length (text) or max items (lists). */
  max?: number;
  min?: number;
  /** Sub-fields for repeater rows. */
  itemFields?: FieldDef[];
  /** Upload tag options (for "uploads"). */
  tags?: FieldOption[];
  accept?: string;
  /** Only show when another field has a given value. */
  showIf?: { field: string; equals: string | boolean };
  /** Only show when this page is selected in pages.selected. */
  forPage?: string;
}

export interface StepDef {
  id: string;
  title: string;
  description?: string;
  /** Weight for the completeness score (sums to 100 across steps). */
  weight: number;
  fields: FieldDef[];
}

export interface PageOption {
  slug: string;
  label: string;
  recommended: boolean;
}

export interface IndustryProfile {
  key: string;
  label: string;
  version: number;
  pages: PageOption[];
  /** Step 6 — industry-specific questions. */
  questions: FieldDef[];
  /** Page-content blocks shown in step 5, keyed by page slug. */
  pageContent: FieldDef[];
}

export interface FormTemplate {
  key: string;
  version: string;
  steps: StepDef[];
}

/** Stored answer value. Long-text fields may carry the AI toggle. */
export type AnswerValue =
  | string
  | number
  | boolean
  | null
  | string[]
  | { value: string; aiWrite: boolean }
  | Record<string, unknown>
  | Record<string, unknown>[];

export type Answers = Record<string, AnswerValue>;
