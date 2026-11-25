/**
 * One-click wp-admin login from the dashboard.
 *
 * The web app makes a random token and sends only its SHA-256 hash here. We make sure the
 * login mu-plugin is in the site (idempotent, also covers sites built before it existed) and
 * store the hash as a 60-second transient for the site's admin user. The token itself never
 * reaches the worker, Temporal history or the WordPress database.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, db, eq, siteEnvironments, sites } from "@acfb/db";
import { docker, wp } from "./exec";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const MU_PLUGIN = path.join(ROOT, "wordpress", "mu-plugins", "acfb-login.php");
const MU_DIR = "/var/www/html/wp-content/mu-plugins";

export async function prepareWpLogin({ projectId, envName, tokenHash }: { projectId: string; envName: "staging" | "live"; tokenHash: string }): Promise<{ ok: true }> {
  if (!/^[0-9a-f]{64}$/.test(tokenHash)) throw new Error("Bad token hash");
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (!site) throw new Error("This project has no site yet");
  const env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, envName)) });
  if (!env) throw new Error(`No ${envName} environment`);

  // Install / refresh the mu-plugin (WordPress loads it automatically, no activation).
  await docker(["exec", "-i", "-u", "www-data", env.containerName, "sh", "-c", `mkdir -p ${MU_DIR} && cat > ${MU_DIR}/acfb-login.php`], {
    input: readFileSync(MU_PLUGIN),
    timeoutMs: 20_000,
  });
  // Only hex and a JSON-encoded login go into the code string.
  const code = `$u = get_user_by('login', ${JSON.stringify(site.wpAdminUser)}); if (!$u) { fwrite(STDERR, 'admin user missing'); exit(1); } set_transient('acfb_login_${tokenHash}', ['user' => $u->ID], 60); echo 'ok';`;
  const { stdout } = await wp(env.containerName, ["eval", code], { timeoutMs: 20_000 });
  if (!stdout.includes("ok")) throw new Error("Could not prepare the login link");
  return { ok: true };
}
