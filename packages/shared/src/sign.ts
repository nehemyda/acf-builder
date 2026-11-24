/**
 * Short-lived signed tokens for preview rendering (worker screenshots, share links).
 * Node-only — not exported from the package index (workflows/client code must not import it).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface PreviewClaims {
  /** project id the token grants read access to */
  p: string;
  /** expiry, unix seconds */
  exp: number;
}

function key() {
  const k = process.env.APP_ENCRYPTION_KEY;
  if (!k) throw new Error("APP_ENCRYPTION_KEY is not set");
  return k;
}

export function signPreviewToken(projectId: string, ttlSeconds = 60 * 30): string {
  const body = Buffer.from(JSON.stringify({ p: projectId, exp: Math.floor(Date.now() / 1000) + ttlSeconds } satisfies PreviewClaims)).toString("base64url");
  const sig = createHmac("sha256", key()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyPreviewToken(token: string | null | undefined): PreviewClaims | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", key()).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString()) as PreviewClaims;
    return c.exp > Date.now() / 1000 ? c : null;
  } catch {
    return null;
  }
}
