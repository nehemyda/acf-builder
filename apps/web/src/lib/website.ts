import "server-only";
import { notFound, redirect } from "next/navigation";
import { clients, db, eq } from "@acfb/db";
import { clientPath, partnerPath } from "./ids";
import { getAccessibleProject, type CurrentUser } from "./session";

type Search = Record<string, string | string[] | undefined>;

/**
 * Loads a client's website for the staff pages under /admin/partners/{PID}/{AG-ID}. Those URLs are
 * rewritten to /admin/projects/{AG-ID}?_p={PID} (next.config.ts); any other address (internal
 * id, order ID, /admin/projects/…, a stale PID) redirects to the canonical one.
 */
export async function loadWebsite(u: CurrentUser, idParam: string, sp: Search, sub = "") {
  const p = await getAccessibleProject(u, idParam);
  if (!p) notFound();
  const [client] = await db.select().from(clients).where(eq(clients.id, p.clientId)).limit(1);
  if (!client) notFound();
  const pid = u.organizationPid;
  if (sp._p !== pid || idParam !== client.agId) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (k !== "_p" && typeof v === "string") q.set(k, v);
    const qs = q.toString();
    redirect(clientPath(pid, client.agId, sub) + (qs ? `?${qs}` : ""));
  }
  const here = clientPath(pid, client.agId);
  const trail = (current?: string) => [
    ...(u.role === "super_admin" ? [{ label: "Partners", href: "/admin/partners" }] : []),
    { label: "Clients", href: partnerPath(pid) },
    current ? { label: `${client.businessName} (${client.agId})`, href: here } : { label: `${client.businessName} (${client.agId})` },
    ...(current ? [{ label: current }] : []),
  ];
  return { p, client, pid, trail, path: (s = "") => clientPath(pid, client.agId, s) };
}
