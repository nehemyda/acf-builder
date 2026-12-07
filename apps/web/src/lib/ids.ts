/**
 * IDs people see, quote and use in URLs (migrations 0021–0022):
 *   partner (reseller / white-label agency, `organizations`) → PID, e.g. "PRBS"
 *   client  (one business + its one website, `clients`)      → AG-ID, e.g. "AG-N4XKQL3VLL" (+ optional Customer ID)
 *   order   (that website, `projects`)                        → Order ID, e.g. "ORD-100042"
 * One website per client: a second website for the same business is a new client + order.
 */
export const isPid = (s: string) => /^[A-Z0-9]{2,8}$/i.test(s);
export const isAgId = (s: string) => /^AG-[A-Z0-9]{10}$/i.test(s);
export const isOrderId = (s: string) => /^ORD-\d{1,12}$/i.test(s);

/** A partner's page: its clients. */
export const partnerPath = (pid: string) => `/admin/partners/${pid}`;
/**
 * A client's page — its website: /admin/partners/{PID}/{AG-ID}[/qa|/content|/agent]. Served by
 * the /admin/projects/[id] pages through a rewrite (next.config.ts).
 */
export const clientPath = (pid: string, agId: string, sub = "") => `/admin/partners/${pid}/${agId}${sub ? `/${sub.replace(/^\//, "")}` : ""}`;
