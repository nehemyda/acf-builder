import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db, projects, sql, withDbContext, eq } from "@acfb/db";

/*
 * Public CC form (/start/<agency>): anyone can fill it without an account. The visitor's draft
 * project is tied to their browser by a signed cookie (and an emailed "continue later" link carrying
 * the same signed value). The client account is created only when they submit.
 */

const COOKIE = "acfb_intake";
const DAYS = 30;

function key() {
  const k = process.env.APP_ENCRYPTION_KEY;
  if (!k) throw new Error("APP_ENCRYPTION_KEY is not set");
  return k;
}

export interface IntakeGrant {
  projectId: string;
  orgId: string;
  exp: number;
}

export function signGrant(g: Omit<IntakeGrant, "exp">, days = DAYS): string {
  const body = Buffer.from(JSON.stringify({ p: g.projectId, o: g.orgId, e: Date.now() + days * 86_400_000 })).toString("base64url");
  const sig = createHmac("sha256", key()).update(`intake:${body}`).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyGrant(value: string | undefined | null): IntakeGrant | null {
  if (!value || value.length > 400) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const want = createHmac("sha256", key()).update(`intake:${body}`).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const j = JSON.parse(Buffer.from(body, "base64url").toString()) as { p?: string; o?: string; e?: number };
    if (!j.p || !j.o || !j.e || j.e < Date.now()) return null;
    return { projectId: j.p, orgId: j.o, exp: j.e };
  } catch {
    return null;
  }
}

export async function setGrantCookie(value: string) {
  (await cookies()).set(COOKIE, value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 86_400 });
}

export async function clearGrantCookie() {
  (await cookies()).delete(COOKIE);
}

/** The visitor's draft (from the cookie), if it is still a draft of this agency. */
export async function currentGrant(orgId?: string): Promise<IntakeGrant | null> {
  const g = verifyGrant((await cookies()).get(COOKIE)?.value);
  if (!g || (orgId && g.orgId !== orgId)) return null;
  return g;
}

/** Guest access to one project (uploads, autosave): the cookie must name it and it must still be a draft. */
export async function guestProject(projectId: string) {
  const g = await currentGrant();
  if (!g || g.projectId !== projectId) return null;
  const p = await withDbContext({ orgId: g.orgId }, () => db.query.projects.findFirst({ where: eq(projects.id, projectId) }));
  if (!p || p.organizationId !== g.orgId || p.status !== "draft") return null;
  return p;
}

/** Agency for a public form link (null when it doesn't exist or its public form is turned off). */
export async function intakeOrg(slug: string): Promise<{ id: string; name: string; slug: string; pid: string } | null> {
  if (!/^[A-Za-z0-9-]{2,64}$/.test(slug)) return null; // slug or PID
  const id = (await withDbContext({}, () => db.execute<{ id: string | null }>(sql`select acfb_intake_org(${slug}) as id`))).rows[0]?.id;
  if (!id) return null;
  const org = await withDbContext({ orgId: id }, () => db.query.organizations.findFirst({ columns: { id: true, name: true, slug: true, pid: true }, where: (o, { eq: e }) => e(o.id, id) }));
  return org ?? null;
}

/* ---------- abuse limits (single local process; good enough until there is a shared cache) ---------- */

const hits = new Map<string, number[]>();

/** true when this IP may start another form (5 per hour). */
export async function allowStart(): Promise<boolean> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || h.get("x-real-ip") || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= 5) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t > 3_600_000)) hits.delete(k);
  return true;
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || h.get("x-real-ip") || "local";
}

/* ---------- agency intake rule (organizations.settings) ---------- */

export interface IntakeSettings {
  /** The public form at /start/<agency> is open. */
  enabled: boolean;
  /** "manual": staff review every submission. "auto": start the design when the rule passes. */
  mode: "manual" | "auto";
  /** Auto-start only when the form is at least this complete (%). */
  minCompleteness: number;
  /** Tell the partner's staff as soon as someone starts the form (a new lead), not only when they submit. */
  notifyOnStart: boolean;
}

export function readIntakeSettings(raw: Record<string, unknown> | null | undefined): IntakeSettings {
  const n = Number(raw?.intakeMinCompleteness);
  return {
    enabled: raw?.publicIntake !== false,
    mode: raw?.intakeMode === "auto" ? "auto" : "manual",
    minCompleteness: Number.isFinite(n) && n >= 0 && n <= 100 ? n : 80,
    notifyOnStart: raw?.intakeNotifyOnStart !== false,
  };
}
