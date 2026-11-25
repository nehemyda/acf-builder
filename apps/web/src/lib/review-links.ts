import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { and, db, desc, eq, gt, isNull, projects, reviewLinks, withDbContext } from "@acfb/db";
import { decryptSecret, encryptSecret } from "@acfb/shared/secret";
import type { ProjectStatus } from "@acfb/shared";

/**
 * Public design-review links (/r/<token>, no login — like markup.io).
 * - The token is 32 random bytes; the DB keeps its SHA-256 (lookup) and an encrypted copy (so staff
 *   can copy the link again). Revoked/expired links stop working at once.
 * - A guest enters name + email once; that identity lives in a signed, httpOnly cookie scoped to
 *   this link and is recorded on every comment/approval (+ IP / user agent on approvals).
 * - A guest acts as the client: comment / approve / request changes only in "design_client_review".
 */

export const REVIEW_LINK_DAYS = 30;
const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

/** Statuses in which a review link shows the design at all (same as the client portal). */
export const LINK_VISIBLE: ProjectStatus[] = [
  "design_client_review", "design_revision", "design_approved", "provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "live",
];

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function key() {
  const k = process.env.APP_ENCRYPTION_KEY;
  if (!k) throw new Error("APP_ENCRYPTION_KEY is not set");
  return k;
}

export const reviewLinkUrl = (token: string) => `${APP_URL}/r/${token}`;

export function newReviewToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: sha256(token), tokenEnc: encryptSecret(token) };
}

/** The project's current (not revoked, not expired) link, with its URL — for staff. */
export async function activeReviewLink(projectId: string) {
  const l = await db.query.reviewLinks.findFirst({
    where: and(eq(reviewLinks.projectId, projectId), isNull(reviewLinks.revokedAt), gt(reviewLinks.expiresAt, new Date())),
    orderBy: desc(reviewLinks.createdAt),
  });
  if (!l) return null;
  return { id: l.id, url: reviewLinkUrl(decryptSecret(l.tokenEnc)), expiresAt: l.expiresAt.toISOString(), lastUsedAt: l.lastUsedAt?.toISOString() ?? null };
}

export type LinkLookup =
  | { ok: true; link: typeof reviewLinks.$inferSelect; project: typeof projects.$inferSelect }
  | { ok: false; reason: "not_found" | "revoked" | "expired" };

export async function resolveReviewLink(token: string): Promise<LinkLookup> {
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) return { ok: false, reason: "not_found" };
  // No session here: RLS lets the holder of the token read just this link row…
  const hash = sha256(token);
  const link = await withDbContext({ reviewToken: hash }, () => db.query.reviewLinks.findFirst({ where: eq(reviewLinks.tokenHash, hash) }));
  if (!link) return { ok: false, reason: "not_found" };
  if (link.revokedAt) return { ok: false, reason: "revoked" };
  if (link.expiresAt <= new Date()) return { ok: false, reason: "expired" };
  // …and then everything runs in the link's agency context (callers use withDbContext too).
  const project = await withDbContext({ orgId: link.organizationId }, () => db.query.projects.findFirst({ where: eq(projects.id, link.projectId) }));
  if (!project || project.organizationId !== link.organizationId) return { ok: false, reason: "not_found" };
  return { ok: true, link, project };
}

/* ---------- Guest identity (signed cookie per link) ---------- */

export interface Guest {
  linkId: string;
  name: string;
  email: string;
}

const cookieName = (linkId: string) => `acfb_rv_${linkId.replace(/-/g, "")}`;

function sign(body: string) {
  return createHmac("sha256", key()).update(`review-guest:${body}`).digest("base64url");
}

export async function setGuest(g: Guest) {
  const body = Buffer.from(JSON.stringify({ l: g.linkId, n: g.name, e: g.email })).toString("base64url");
  (await cookies()).set(cookieName(g.linkId), `${body}.${sign(body)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: APP_URL.startsWith("https://"),
    path: "/r",
    maxAge: REVIEW_LINK_DAYS * 24 * 3600,
  });
}

export async function getGuest(linkId: string): Promise<Guest | null> {
  const raw = (await cookies()).get(cookieName(linkId))?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  const a = Buffer.from(sig, "base64url");
  const b = Buffer.from(sign(body), "base64url");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const v = JSON.parse(Buffer.from(body, "base64url").toString()) as { l: string; n: string; e: string };
    return v.l === linkId && v.n && v.e ? { linkId, name: v.n, email: v.e } : null;
  } catch {
    return null;
  }
}
