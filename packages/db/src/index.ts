import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export * from "./schema";
export * from "./audit";
export * from "./ops";
export { schema };

const globalForDb = globalThis as unknown as { __acfbPool?: pg.Pool };

/** One pool per process (survives Next.js hot reload). */
export const pool =
  globalForDb.__acfbPool ??
  new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://acfb:acfb@localhost:5433/acfb", max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.__acfbPool = pool;

export const db = drizzle(pool, { schema });
export type DB = typeof db;
