/**
 * Known causes (no AI, $0). Matched before asking Gemini; each gives a stable fingerprint so the
 * same problem groups across projects. Phase 2 moves these into data the agent can extend (docs/09 §11).
 */
import type { OpsExplanation } from "@acfb/db";

export interface KnownCause {
  id: string;
  /** Tested against the error text / failing check ids + titles of the evidence. */
  match: RegExp;
  kinds?: string[];
  explain: OpsExplanation;
}

export const KNOWN_CAUSES: KnownCause[] = [
  {
    id: "gemini-unavailable",
    match: /\b503\b|high demand|overloaded|UNAVAILABLE|model is overloaded/i,
    explain: {
      cause: "Gemini was overloaded and didn't answer, so the AI step couldn't finish.",
      component: "gemini",
      fix: "Press Retry in a few minutes; nothing to fix in the platform (temporary Google capacity problem).",
      retry: true,
      severity: "low",
    },
  },
  {
    id: "gemini-quota",
    match: /\b429\b|RESOURCE_EXHAUSTED|quota|rate limit/i,
    explain: {
      cause: "The Gemini API key hit its usage limit.",
      component: "gemini",
      fix: "Wait for the limit to reset or raise the quota in Google AI Studio, then Retry.",
      retry: false,
      severity: "high",
    },
  },
  {
    id: "gemini-not-configured",
    match: /Gemini is not configured|GEMINI_API_KEY/i,
    explain: {
      cause: "Gemini isn't configured on this server, so the AI couldn't run.",
      component: "infra",
      fix: "Set the Gemini key and models in .env and restart the worker, then Retry.",
      retry: false,
      severity: "high",
    },
  },
  {
    id: "worker-timeout",
    match: /heartbeat|timed? ?out|TIMEOUT|deadline exceeded|activity task timed out/i,
    explain: {
      cause: "A step took too long or the worker restarted while it was running.",
      component: "infra",
      fix: "Press Retry; if it keeps happening, check the worker is running and not restarted by code changes.",
      retry: true,
      severity: "medium",
    },
  },
  {
    id: "docker",
    match: /ECONNREFUSED|docker|container .*(not running|exited)|Cannot connect to the Docker daemon|colima/i,
    kinds: ["build"],
    explain: {
      cause: "WordPress couldn't be set up because Docker (Colima) or a container wasn't available.",
      component: "infra",
      fix: "Start Colima / Docker (pnpm infra:up), then Retry.",
      retry: true,
      severity: "high",
    },
  },
  {
    id: "duplicate-id",
    match: /Duplicate (section )?id/i,
    explain: {
      cause: "Two sections got the same id, so the design failed validation.",
      component: "ai-generator",
      fix: "Retry; the generator now renames duplicate ids — if this still appears, the dedupe step was bypassed.",
      retry: true,
      severity: "medium",
    },
  },
  {
    id: "color-contrast",
    match: /color-contrast/i,
    kinds: ["qa"],
    explain: {
      cause: "Some text is too light against its background (accessibility contrast check).",
      component: "validator",
      fix: "Ask the AI edit agent to darken the text on the listed page; the colour validator should catch this case.",
      retry: false,
      severity: "medium",
    },
  },
  {
    id: "missing-h1",
    match: /page-has-heading-one|heading-one|missing h1|no <h1>|\b0 <h1>/i,
    kinds: ["qa"],
    explain: {
      cause: "A page has no main heading (H1).",
      component: "ai-generator",
      fix: "Add a hero or page title section to that page; the generator's H1 guard should prevent this.",
      retry: false,
      severity: "medium",
    },
  },
  {
    id: "visual-diff",
    match: /^visual-diff$/,
    kinds: ["qa"],
    explain: {
      cause: "A WordPress page looks noticeably different from the approved design preview.",
      component: "section",
      fix: "Compare the two in the QA report; a small difference is usually fonts or images loading — a big one means the PHP template and React component differ (run pnpm parity).",
      retry: true,
      severity: "low",
    },
  },
  {
    id: "broken-links",
    match: /broken link|links?:.*(404|failed)|link-name/i,
    kinds: ["qa"],
    explain: {
      cause: "One or more links on the site don't work or have no readable name.",
      component: "content",
      fix: "Fix the listed links in the content (or with the AI edit agent).",
      retry: false,
      severity: "low",
    },
  },
  {
    id: "starter-fallback",
    match: /^starter-fallback$/,
    kinds: ["fallback"],
    explain: {
      cause: "The AI design didn't succeed, so the client got the plain starter design.",
      component: "ai-generator",
      fix: "Generate a new design version; if the evidence shows Gemini errors this was temporary.",
      retry: true,
      severity: "medium",
    },
  },
];

/** First known cause whose pattern matches any of the texts. */
export function matchKnownCause(kind: string, texts: string[]): KnownCause | null {
  for (const c of KNOWN_CAUSES) {
    if (c.kinds && !c.kinds.includes(kind)) continue;
    if (texts.some((t) => c.match.test(t))) return c;
  }
  return null;
}

/** Stable fingerprint for an unknown cause: error text without ids, numbers, urls. */
export function fingerprintOf(kind: string, texts: string[]): string {
  const norm = (texts[0] ?? "unknown")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, "<id>")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return `${kind}:${norm}`;
}
