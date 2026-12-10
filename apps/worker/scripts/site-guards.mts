/**
 * Puts the login + lock mu-plugins (and ACFB_ENV) on every running site: live becomes read-only in
 * wp-admin, automatic updates go off everywhere. New sites get them during the build; this is for
 * sites built before the lock existed. Idempotent.
 *   pnpm --filter @acfb/worker exec tsx --env-file=../../.env scripts/site-guards.mts
 */
import { db, pool, sites } from "@acfb/db";
import { ensureSiteGuards } from "../src/sites/guard.ts";

for (const s of await db.select().from(sites)) {
  try {
    const r = await ensureSiteGuards({ projectId: s.projectId });
    console.log(`${s.slug}: ${r.envs.join(", ") || "nothing built"}`);
  } catch (e) {
    console.log(`${s.slug}: skipped (${(e as Error).message.split("\n")[0]})`);
  }
}
await pool.end();
