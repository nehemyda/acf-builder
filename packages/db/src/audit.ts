import { randomUUID } from "node:crypto";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ActorType } from "@acfb/shared";
import { auditLogs } from "./schema";

export interface AuditEntry {
  organizationId: string;
  actorType: ActorType;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
}

/** Writes one append-only audit row. Pass a transaction to keep it atomic with the change. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function writeAudit(db: NodePgDatabase<any>, entry: AuditEntry): Promise<string> {
  // Id made here, not via RETURNING: under RLS (review-link paths) the new row may not be readable back.
  const id = randomUUID();
  await db.insert(auditLogs).values({
    id,
    organizationId: entry.organizationId,
    actorType: entry.actorType,
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
    meta: entry.meta ?? null,
  });
  return id;
}
