import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

await migrate(db, { migrationsFolder: new URL("../migrations", import.meta.url).pathname });

// Audit log is append-only: block UPDATE/DELETE at the database level.
await pool.query(`
  CREATE OR REPLACE FUNCTION acfb_block_mutation() RETURNS trigger AS $$
  BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
  END;
  $$ LANGUAGE plpgsql;
`);
for (const table of ["audit_logs", "approvals", "agent_actions"]) {
  await pool.query(`DROP TRIGGER IF EXISTS ${table}_append_only ON ${table};`);
  await pool.query(
    `CREATE TRIGGER ${table}_append_only BEFORE UPDATE OR DELETE ON ${table} FOR EACH ROW EXECUTE FUNCTION acfb_block_mutation();`,
  );
}

console.log("✔ migrations applied");
await pool.end();
