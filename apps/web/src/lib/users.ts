import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { account, memberships, user, type DB, eq } from "@acfb/db";
import type { Role } from "@acfb/shared";

export interface NewUser {
  name: string;
  email: string;
  password: string;
  organizationId: string;
  role: Role;
  clientId?: string | null;
}

/**
 * Creates a user with an email/password credential and an org membership.
 * Mirrors what Better Auth stores for email sign-up (provider "credential").
 */
export async function createUserWithPassword(db: DB, input: NewUser): Promise<string> {
  const email = input.email.trim().toLowerCase();
  const existing = await db.query.user.findFirst({ where: eq(user.email, email) });
  if (existing) throw new Error(`A user with email ${email} already exists`);

  const id = randomUUID();
  const hash = await hashPassword(input.password);
  await db.transaction(async (tx) => {
    await tx.insert(user).values({ id, name: input.name, email, emailVerified: true });
    await tx.insert(account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
    await tx.insert(memberships).values({
      userId: id,
      organizationId: input.organizationId,
      role: input.role,
      clientId: input.clientId ?? null,
    });
  });
  return id;
}

/** Readable temporary password, e.g. "Maple-Orbit-4821". */
export function generateTempPassword(): string {
  const words = ["Maple", "Orbit", "Cedar", "Harbor", "Falcon", "Lumen", "Quartz", "River", "Summit", "Willow", "Ember", "Nova"];
  const pick = () => words[Math.floor(Math.random() * words.length)];
  return `${pick()}-${pick()}-${Math.floor(1000 + Math.random() * 9000)}`;
}
