/**
 * Fails if a table that holds tenant data has no Row Level Security (migration 0008_tenant_rls).
 * Run after adding tables: pnpm --filter @acfb/db rls:check
 */
import pg from "pg";

/** Tables that are global on purpose (auth, templates). */
const GLOBAL = new Set(["user", "session", "account", "verification", "form_templates"]);
const TENANT_COLUMNS = ["organization_id", "project_id", "site_id", "environment_id", "session_id", "user_id"];

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const { rows } = await pool.query<{ table: string; rls: boolean; policies: number; keyed: boolean }>(
  `SELECT t.tablename AS table, t.rowsecurity AS rls,
          (SELECT count(*)::int FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename) AS policies,
          EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = t.tablename AND c.column_name = ANY($1)) AS keyed
     FROM pg_tables t WHERE t.schemaname = 'public' ORDER BY 1`,
  [TENANT_COLUMNS],
);
const bad = rows.filter((r) => !GLOBAL.has(r.table) && (r.keyed || r.rls) && (!r.rls || r.policies === 0));
const unknown = rows.filter((r) => !GLOBAL.has(r.table) && !r.keyed && !r.rls);
for (const r of rows) console.log(`${r.rls ? "✔" : GLOBAL.has(r.table) ? "·" : "✖"} ${r.table}${GLOBAL.has(r.table) ? " (global)" : ""}`);
if (unknown.length) console.log(`\n? No tenant column and no RLS (decide: global or tenant): ${unknown.map((r) => r.table).join(", ")}`);
await pool.end();
if (bad.length || unknown.length) {
  console.error(`\n✖ Missing Row Level Security: ${[...bad, ...unknown].map((r) => r.table).join(", ")}`);
  process.exit(1);
}
console.log("\n✔ every tenant table has Row Level Security");
