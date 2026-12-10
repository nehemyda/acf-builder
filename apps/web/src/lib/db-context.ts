import "server-only";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { setDbContextResolver, type DbContext } from "@acfb/db";

/**
 * Row Level Security context for web requests (packages/db/src/context.ts): the signed-in user's
 * agency. Public paths (review links, signed render / asset keys) set their own context with
 * withDbContext. Outside a request, or without a session, the context is empty: tenant tables
 * look empty (fail closed).
 *
 * Memoized per session cookie for a few seconds: route handlers and server actions don't share
 * React's per-request cache, and this runs before every query.
 */
const TTL_MS = 5_000;
const memo = new Map<string, { at: number; ctx: Promise<DbContext | null> }>();

setDbContextResolver(async () => {
  let token: string | null = null;
  try {
    token = getSessionCookie(await headers());
  } catch {
    return null; // not inside a request
  }
  if (!token) return null;
  const now = Date.now();
  const hit = memo.get(token);
  if (hit && now - hit.at < TTL_MS) return hit.ctx;
  const ctx = (async () => {
    const { getCurrentUser } = await import("./session");
    const u = await getCurrentUser();
    return u ? { orgId: u.organizationId, userId: u.id } : null;
  })();
  memo.set(token, { at: now, ctx });
  if (memo.size > 500) for (const [k, v] of memo) if (now - v.at > TTL_MS) memo.delete(k);
  return ctx;
});
