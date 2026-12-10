/**
 * Tenant context for Postgres Row Level Security (migration 0008_tenant_rls).
 *
 * In the web app (ACFB_DB_RLS=app) every pooled connection runs as role acfb_app and, before each
 * query, gets app.org_id / app.user_id / app.review_token from:
 *   1. an explicit withDbContext({...}, fn) around the call (public paths, the session lookup), or
 *   2. the resolver the web app registers (the signed-in user's agency for this request).
 * No context → every tenant table looks empty (fail closed).
 *
 * The worker, migrations and scripts don't set ACFB_DB_RLS: they connect as the owner and act for
 * the system across agencies.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export interface DbContext {
  orgId?: string | null;
  userId?: string | null;
  /** SHA-256 of a public review-link token (lets that one link row be read). */
  reviewToken?: string | null;
}

const g = globalThis as unknown as { __acfbDbCtx?: AsyncLocalStorage<DbContext>; __acfbDbResolver?: () => Promise<DbContext | null> };
const store = (g.__acfbDbCtx ??= new AsyncLocalStorage<DbContext>());

/**
 * Runs fn with an explicit context (overrides the resolver for everything awaited inside).
 * Awaits INSIDE the context: drizzle queries are lazy thenables that only run when awaited, so
 * returning one unawaited would execute it after the context has ended.
 */
export function withDbContext<T>(ctx: DbContext, fn: () => PromiseLike<T> | T): Promise<T> {
  return store.run(ctx, async () => await fn());
}

/** The web app registers how to find the current request's agency (from the session). */
export function setDbContextResolver(fn: () => Promise<DbContext | null>) {
  g.__acfbDbResolver = fn;
}

export async function currentDbContext(): Promise<DbContext> {
  const explicit = store.getStore();
  if (explicit) return explicit;
  const resolver = g.__acfbDbResolver;
  if (!resolver) return {};
  // The resolver itself queries (session, membership): run it with an empty explicit context.
  return (await store.run({}, async () => await resolver())) ?? {};
}

export const rlsEnabled = () => process.env.ACFB_DB_RLS === "app";
