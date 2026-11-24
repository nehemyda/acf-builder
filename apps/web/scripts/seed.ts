/**
 * Local demo seed. Safe to re-run (skips if the org exists).
 * Run: pnpm db:seed
 *
 * These are LOCAL TEST ACCOUNTS for the demo only — not real credentials.
 */
import { clients, db, organizations, pool, writeAudit, eq } from "@acfb/db";
import { createUserWithPassword } from "../src/lib/users";

export const SEED_ACCOUNTS = [
  { role: "super_admin", name: "Sam Super", email: "super@acfb.localhost", password: "Demo-Super-2026" },
  { role: "admin", name: "Alex Admin", email: "admin@acfb.localhost", password: "Demo-Admin-2026" },
  { role: "designer", name: "Dana Designer", email: "designer@acfb.localhost", password: "Demo-Design-2026" },
  { role: "client", name: "Dr. Priya Shah", email: "client@acfb.localhost", password: "Demo-Client-2026" },
] as const;

async function main() {
  const slug = "company-agency";
  const existing = await db.query.organizations.findFirst({ where: eq(organizations.slug, slug) });
  if (existing) {
    console.log("✔ Seed already applied (organization exists). Nothing to do.");
    return;
  }

  const [org] = await db.insert(organizations).values({ name: "Company Agency", slug }).returning();
  if (!org) throw new Error("org insert failed");

  const [client] = await db
    .insert(clients)
    .values({
      organizationId: org.id,
      businessName: "Bright Smile Dental",
      contactName: "Dr. Priya Shah",
      contactEmail: "client@acfb.localhost",
    })
    .returning();
  if (!client) throw new Error("client insert failed");

  for (const a of SEED_ACCOUNTS) {
    const id = await createUserWithPassword(db, {
      name: a.name,
      email: a.email,
      password: a.password,
      organizationId: org.id,
      role: a.role,
      clientId: a.role === "client" ? client.id : null,
    });
    await writeAudit(db, {
      organizationId: org.id,
      actorType: "system",
      actorId: null,
      action: "user.created",
      entityType: "user",
      entityId: id,
      after: { email: a.email, role: a.role },
      meta: { source: "seed" },
    });
  }

  console.log("✔ Seeded organization, client and demo accounts:");
  for (const a of SEED_ACCOUNTS) console.log(`   ${a.role.padEnd(12)} ${a.email}`);
  console.log("   (passwords are in apps/web/scripts/seed.ts)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
