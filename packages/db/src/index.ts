import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { currentDbContext, rlsEnabled, type DbContext } from "./context";
import * as schema from "./schema";

export * from "./schema";
export * from "./audit";
export * from "./ops";
export { schema };
export { withDbContext, setDbContextResolver, currentDbContext, rlsEnabled, type DbContext } from "./context";

const globalForDb = globalThis as unknown as { __acfbPool?: pg.Pool; __acfbPoolRls?: pg.Pool };

const connectionString = process.env.DATABASE_URL ?? "postgres://acfb:acfb@localhost:5433/acfb";

/**
 * Web app pool (ACFB_DB_RLS=app): every connection runs as acfb_app, so Postgres Row Level
 * Security applies, and gets the tenant context (context.ts) before every query / transaction.
 */
class TenantPool extends pg.Pool {
  private restricted = new WeakSet<pg.PoolClient>();

  // The context is resolved BEFORE a connection is taken: resolving it may itself query (session,
  // membership), and holding a connection while waiting for another can exhaust the pool.
  private async prepare(client: pg.PoolClient, ctx: DbContext) {
    if (!this.restricted.has(client)) {
      await client.query("SET ROLE acfb_app");
      this.restricted.add(client);
    }
    await client.query(
      "SELECT set_config('app.org_id', $1, false), set_config('app.user_id', $2, false), set_config('app.review_token', $3, false)",
      [ctx.orgId ?? "", ctx.userId ?? "", ctx.reviewToken ?? ""],
    );
  }

  // @ts-expect-error -- pg's overloads; drizzle calls the promise forms
  override async connect(cb?: (err: Error | undefined, client?: pg.PoolClient, done?: (release?: unknown) => void) => void): Promise<pg.PoolClient> {
    const ctx = await currentDbContext();
    const client = await super.connect();
    try {
      await this.prepare(client, ctx);
    } catch (e) {
      client.release(e as Error);
      if (cb) return cb(e as Error) as never;
      throw e;
    }
    if (cb) return cb(undefined, client, () => client.release()) as never;
    return client;
  }

  // @ts-expect-error -- pg's overloads; drizzle calls the promise forms
  override async query(...args: unknown[]) {
    const client = await this.connect();
    try {
      return await (client.query as (...a: unknown[]) => Promise<unknown>)(...args);
    } finally {
      client.release();
    }
  }
}

/** One pool per process (survives Next.js hot reload). */
export const pool: pg.Pool = rlsEnabled()
  ? (globalForDb.__acfbPoolRls ??= new TenantPool({ connectionString, max: 10 }) as unknown as pg.Pool)
  : (globalForDb.__acfbPool ??= new pg.Pool({ connectionString, max: 10 }));

export const db = drizzle(pool, { schema });
export type DB = typeof db;
