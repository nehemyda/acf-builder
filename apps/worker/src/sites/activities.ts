/**
 * Site activities (Phase 3): provision WordPress, install plugins, deploy theme,
 * import content, snapshots and restore. Every step is idempotent so a retried
 * workflow continues where it stopped (site_environments.steps).
 */
import { createHash, randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assetAlts, assetIds, buildTheme, specToPayload, THEME_DIR } from "@acfb/acf-compiler";
import {
  and,
  assets,
  db,
  deployments,
  designs,
  desc,
  eq,
  inArray,
  projects,
  siteEnvironments,
  sites,
  snapshots,
  sql,
  writeAudit,
} from "@acfb/db";
import { decryptSecret, encryptSecret, generatePassword } from "@acfb/shared/secret";
import { ensureBucket, getObjectBytes } from "../storage";
import { docker, run, sleep, wp } from "./exec";
import { installGuards, markStagingChanged, relockLive } from "./guard";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DATA = path.join(ROOT, "data");
const SITES_PORT = process.env.SITES_PORT ?? "8088";
const BASE_DOMAIN = process.env.BASE_DOMAIN ?? "acfb.localhost";
const WP_IMAGE = process.env.WP_IMAGE ?? "acfb/wordpress:1";
const MARIADB = process.env.MARIADB_CONTAINER ?? "acfb-mariadb-1";
const ROOT_PW = () => {
  const v = process.env.MARIADB_ROOT_PASSWORD;
  if (!v) throw new Error("MARIADB_ROOT_PASSWORD is not set in .env");
  return v;
};

type Env = typeof siteEnvironments.$inferSelect;
type Site = typeof sites.$inferSelect;

async function loadEnv(envId: string): Promise<{ env: Env; site: Site }> {
  const env = await db.query.siteEnvironments.findFirst({ where: eq(siteEnvironments.id, envId) });
  if (!env) throw new Error(`Environment ${envId} not found`);
  const site = await db.query.sites.findFirst({ where: eq(sites.id, env.siteId) });
  if (!site) throw new Error("Site not found");
  return { env, site };
}

async function setStep(envId: string, step: string | null, done?: string) {
  await db
    .update(siteEnvironments)
    .set({
      currentStep: step,
      ...(done ? { steps: sql`(select jsonb_agg(distinct x) from jsonb_array_elements_text(${siteEnvironments.steps} || ${JSON.stringify([done])}::jsonb) x)` } : {}),
    })
    .where(eq(siteEnvironments.id, envId));
}

const has = (env: Env, step: string) => env.steps.includes(step);

/* ---------------- Site record ---------------- */

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "site";
}

/** Creates the site + staging environment records (once). */
export async function ensureSite({ projectId }: { projectId: string }): Promise<{ siteId: string; envId: string }> {
  const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!project) throw new Error("Project not found");
  let site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (!site) {
    let slug = slugify(project.name);
    for (let n = 2; await db.query.sites.findFirst({ where: eq(sites.slug, slug) }); n++) slug = `${slugify(project.name)}-${n}`;
    const repo = path.join(DATA, "sites", slug, "repo");
    [site] = await db
      .insert(sites)
      .values({ organizationId: project.organizationId, projectId, slug, gitRepoPath: repo, wpAdminUser: "acfb-admin", wpAdminPasswordEnc: encryptSecret(generatePassword()) })
      .returning();
    await writeAudit(db, { organizationId: project.organizationId, actorType: "system", actorId: null, action: "site.created", entityType: "project", entityId: projectId, after: { slug } });
  }
  let env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site!.id), eq(siteEnvironments.name, "staging")) });
  if (!env) {
    const host = `${site!.slug}-staging.${BASE_DOMAIN}`;
    const short = site!.slug.replace(/-/g, "_").slice(0, 40);
    [env] = await db
      .insert(siteEnvironments)
      .values({
        siteId: site!.id,
        name: "staging",
        host,
        url: `http://${host}:${SITES_PORT}`,
        containerName: `acfb-site-${site!.slug}-staging`,
        volumeName: `acfb_site_${short}_staging`,
        dbName: `wp_${short}_stg`.slice(0, 64),
        dbUser: `u_${short}_stg`.slice(0, 32),
        dbPasswordEnc: encryptSecret(generatePassword()),
      })
      .returning();
  }
  return { siteId: site!.id, envId: env!.id };
}

/* ---------------- Provision: DB + container + WordPress ---------------- */

async function mariadb(sqlText: string) {
  await docker(["exec", "-i", "-e", `MYSQL_PWD=${ROOT_PW()}`, MARIADB, "mariadb", "-uroot"], { input: sqlText, secrets: [ROOT_PW()] });
}

async function containerRunning(name: string) {
  try {
    const { stdout } = await docker(["inspect", "-f", "{{.State.Running}}", name]);
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

async function chownWpContent(container: string, sub = "wp-content") {
  await docker(["exec", "-u", "root", container, "chown", "-R", "www-data:www-data", `/var/www/html/${sub}`]);
}

export async function provisionEnvironment({ envId }: { envId: string }) {
  let { env, site } = await loadEnv(envId);
  const dbPw = decryptSecret(env.dbPasswordEnc);
  const adminPw = decryptSecret(site.wpAdminPasswordEnc);

  await setStep(envId, "Creating database");
  if (!has(env, "db")) {
    const q = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, "");
    await mariadb(
      `CREATE DATABASE IF NOT EXISTS \`${q(env.dbName)}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
       CREATE USER IF NOT EXISTS '${q(env.dbUser)}'@'%' IDENTIFIED BY '${dbPw}';
       ALTER USER '${q(env.dbUser)}'@'%' IDENTIFIED BY '${dbPw}';
       GRANT ALL PRIVILEGES ON \`${q(env.dbName)}\`.* TO '${q(env.dbUser)}'@'%'; FLUSH PRIVILEGES;`,
    );
    await setStep(envId, "Creating database", "db");
  }

  await setStep(envId, "Starting WordPress container");
  if (!(await containerRunning(env.containerName))) {
    await docker(["rm", "-f", env.containerName]).catch(() => undefined);
    await docker(["volume", "create", env.volumeName]);
    const r = env.containerName;
    await docker(
      [
        "run", "-d", "--name", env.containerName, "--network", "acfb-sites", "--restart", "unless-stopped",
        "-v", `${env.volumeName}:/var/www/html`,
        "-e", "WORDPRESS_DB_HOST=mariadb", "-e", `WORDPRESS_DB_NAME=${env.dbName}`, "-e", `WORDPRESS_DB_USER=${env.dbUser}`, "-e", `WORDPRESS_DB_PASSWORD=${dbPw}`,
        "-e", `WORDPRESS_CONFIG_EXTRA=define('DISABLE_WP_CRON', true); define('WP_ENVIRONMENT_TYPE', '${env.name === "live" ? "production" : "staging"}'); define('AUTOMATIC_UPDATER_DISABLED', true);`,
        "-e", "ACFB_SMTP_HOST=mailpit", "-e", "ACFB_SMTP_PORT=1025",
        "-l", "traefik.enable=true",
        "-l", `traefik.http.routers.${r}.rule=Host(\`${env.host}\`)`,
        "-l", `traefik.http.routers.${r}.entrypoints=web`,
        "-l", `traefik.http.services.${r}.loadbalancer.server.port=80`,
        "-l", `acfb.site=${site.slug}`, "-l", `acfb.env=${env.name}`,
        WP_IMAGE,
      ],
      { secrets: [dbPw] },
    );
  }
  // The image copies WordPress core into the volume on first start.
  for (let i = 0; i < 60; i++) {
    try {
      await docker(["exec", env.containerName, "test", "-f", "/var/www/html/wp-config.php"]);
      break;
    } catch {
      await sleep(1000);
    }
  }
  await setStep(envId, "Starting WordPress container", "container");

  ({ env } = await loadEnv(envId));
  if (!has(env, "wp_install")) {
    await setStep(envId, "Installing WordPress");
    for (let i = 0; i < 30; i++) {
      try {
        await wp(env.containerName, ["db", "check", "--quiet"]);
        break;
      } catch {
        await sleep(1000);
      }
    }
    const installed = await wp(env.containerName, ["core", "is-installed"]).then(() => true, () => false);
    if (!installed) {
      await wp(
        env.containerName,
        ["core", "install", `--url=${env.url}`, `--title=${site.slug}`, `--admin_user=${site.wpAdminUser}`, `--admin_password=${adminPw}`, `--admin_email=admin@${BASE_DOMAIN}`, "--skip-email"],
        { secrets: [adminPw] },
      );
    }
    const c = env.containerName;
    await wp(c, ["option", "update", "timezone_string", "America/Chicago"]);
    await wp(c, ["option", "update", "blog_public", env.name === "staging" ? "0" : "1"]);
    await wp(c, ["rewrite", "structure", "/%postname%/", "--hard"]);
    await wp(c, ["plugin", "delete", "hello", "akismet"]).catch(() => undefined);
    await wp(c, ["post", "delete", "1", "2", "3", "--force"]).catch(() => undefined);
    await wp(c, ["theme", "delete", "--all"]).catch(() => undefined);
    const { stdout: ver } = await wp(c, ["core", "version"]);
    const { stdout: php } = await docker(["exec", c, "php", "-r", "echo PHP_VERSION;"]);
    await db.update(siteEnvironments).set({ wpVersion: ver.trim(), phpVersion: php.trim() }).where(eq(siteEnvironments.id, envId));
    await setStep(envId, "Installing WordPress", "wp_install");
  }
  await setStep(envId, null);
}

/* ---------------- Plugins (Composer bundle, shared by all sites) ---------------- */

const PLUGIN_DIR = path.join(DATA, "wp-plugins");

const BUNDLE = ["advanced-custom-fields-pro", "seo-by-rank-math", "safe-svg"];

/** The platform plugin stack in data/wp-plugins (Composer). `force` fetches the newest versions. */
async function ensurePluginBundle(force = false): Promise<string[]> {
  const key = process.env.ACF_PRO_KEY;
  if (!key) throw new Error("ACF Pro is required: add ACF_PRO_KEY to .env (then restart the worker) and retry the build.");
  mkdirSync(PLUGIN_DIR, { recursive: true });
  const src = readFileSync(path.join(ROOT, "wordpress/composer.json"), "utf8");
  const hash = createHash("sha256").update(src).digest("hex");
  const stamp = path.join(PLUGIN_DIR, ".installed");
  if (force || !(existsSync(stamp) && readFileSync(stamp, "utf8") === hash && existsSync(path.join(PLUGIN_DIR, "plugins/advanced-custom-fields-pro")))) {
    writeFileSync(path.join(PLUGIN_DIR, "composer.json"), src);
    const auth = JSON.stringify({ "http-basic": { "connect.advancedcustomfields.com": { username: key, password: `http://${BASE_DOMAIN}` } } });
    await run("composer", ["update", "--no-interaction", "--no-dev", "--no-progress", "--prefer-dist"], { cwd: PLUGIN_DIR, env: { COMPOSER_AUTH: auth }, timeoutMs: 600_000, secrets: [key] });
    writeFileSync(stamp, hash);
  }
  return BUNDLE;
}

export async function installPlugins({ envId }: { envId: string }) {
  const { env } = await loadEnv(envId);
  if (has(env, "plugins")) return;
  await setStep(envId, "Installing plugins (ACF Pro, Rank Math, Safe SVG)");
  const plugins = await ensurePluginBundle();
  for (const p of plugins) {
    await docker(["exec", "-u", "root", env.containerName, "rm", "-rf", `/var/www/html/wp-content/plugins/${p}`]);
    await docker(["cp", path.join(PLUGIN_DIR, "plugins", p), `${env.containerName}:/var/www/html/wp-content/plugins/${p}`]);
  }
  await chownWpContent(env.containerName, "wp-content/plugins");
  await wp(env.containerName, ["config", "set", "ACF_PRO_LICENSE", process.env.ACF_PRO_KEY!, "--type=constant"], { secrets: [process.env.ACF_PRO_KEY!] });
  await wp(env.containerName, ["plugin", "activate", ...plugins]);
  // The constant alone doesn't activate the license; ask ACF to activate it now (enables updates).
  await wp(env.containerName, ["eval", "if (function_exists('acf_pro_activate_license')) { acf_pro_activate_license(ACF_PRO_LICENSE, true, true); }"]).catch(() => undefined);
  // Rank Math: skip its setup wizard on fresh installs.
  await wp(env.containerName, ["option", "update", "rank_math_wizard_completed", "1"]).catch(() => undefined);
  // Without this Rank Math prints no SEO tags at all (found by QA: "missing meta description").
  await wp(env.containerName, ["option", "update", "rank_math_registration_skip", "1"]).catch(() => undefined);
  // One-click login + lock (live read-only, no automatic updates).
  await installGuards(env.containerName, env.name);
  await setStep(envId, null, "plugins");
}

/* ---------------- Theme deploy (git per site) ---------------- */

async function git(repo: string, args: string[]) {
  return run("git", ["-C", repo, ...args]);
}

export async function deployTheme({ envId, designId }: { envId: string; designId: string }): Promise<{ commit: string }> {
  const { env, site } = await loadEnv(envId);
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec) throw new Error("Design not found");
  await setStep(envId, "Building theme");
  buildTheme();

  const repo = site.gitRepoPath;
  mkdirSync(repo, { recursive: true });
  if (!existsSync(path.join(repo, ".git"))) {
    await git(repo, ["init", "-q", "-b", "main"]);
    await git(repo, ["config", "user.name", "ACF Builder"]);
    await git(repo, ["config", "user.email", `builder@${BASE_DOMAIN}`]);
  }
  rmSync(path.join(repo, "theme"), { recursive: true, force: true });
  cpSync(THEME_DIR, path.join(repo, "theme"), { recursive: true, filter: (s) => !s.includes(`${path.sep}acf-json-local`) });
  writeFileSync(path.join(repo, "design.json"), JSON.stringify(d.spec, null, 2));
  writeFileSync(path.join(repo, "README.md"), `# ${site.slug}\n\nGenerated by ACF Builder. \`theme/\` is deployed to wp-content/themes/acfb; \`design.json\` is the approved Design Spec (v${d.version}).\n`);
  await git(repo, ["add", "-A"]);
  const dirty = await git(repo, ["status", "--porcelain"]);
  if (dirty.stdout.trim()) await git(repo, ["commit", "-q", "-m", `Build design v${d.version} (${designId.slice(0, 8)})`]);
  const commit = (await git(repo, ["rev-parse", "HEAD"])).stdout.trim();

  await setStep(envId, "Deploying theme");
  await docker(["exec", "-u", "root", env.containerName, "rm", "-rf", "/var/www/html/wp-content/themes/acfb"]);
  await docker(["cp", path.join(repo, "theme"), `${env.containerName}:/var/www/html/wp-content/themes/acfb`]);
  await chownWpContent(env.containerName, "wp-content/themes");
  await wp(env.containerName, ["theme", "activate", "acfb"]);
  await db.update(siteEnvironments).set({ themeCommit: commit }).where(eq(siteEnvironments.id, envId));
  await setStep(envId, null, "theme");
  return { commit };
}

/* ---------------- Content: media + ACF fields ---------------- */

export async function importContent({ envId, designId }: { envId: string; designId: string }): Promise<{ pages: number; media: number }> {
  const { env } = await loadEnv(envId);
  const d = await db.query.designs.findFirst({ where: eq(designs.id, designId) });
  if (!d?.spec) throw new Error("Design not found");
  const tmp = path.join(os.tmpdir(), `acfb-import-${randomUUID()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    await setStep(envId, "Uploading images");
    const media = { ...env.media };
    const ids = assetIds(d.spec).filter((id) => !media[id]);
    const alts = assetAlts(d.spec);
    if (ids.length) {
      const rows = await db.select().from(assets).where(inArray(assets.id, ids));
      for (const a of rows) {
        const ext = path.extname(a.fileName) || ".bin";
        const local = path.join(tmp, `${a.id}${ext}`);
        writeFileSync(local, await getObjectBytes(a.storageKey));
        await docker(["cp", local, `${env.containerName}:/tmp/${a.id}${ext}`]);
        await docker(["exec", "-u", "root", env.containerName, "chown", "www-data", `/tmp/${a.id}${ext}`]);
        const { stdout } = await wp(env.containerName, ["media", "import", `/tmp/${a.id}${ext}`, `--title=${a.fileName}`, `--alt=${alts[a.id] ?? a.fileName}`, "--porcelain"]);
        media[a.id] = Number(stdout.trim());
        await docker(["exec", "-u", "root", env.containerName, "rm", "-f", `/tmp/${a.id}${ext}`]);
      }
      await db.update(siteEnvironments).set({ media }).where(eq(siteEnvironments.id, envId));
    }

    await setStep(envId, "Filling ACF fields");
    const payload = specToPayload(d.spec, media);
    const file = path.join(tmp, "payload.json");
    writeFileSync(file, JSON.stringify(payload));
    await docker(["cp", file, `${env.containerName}:/tmp/acfb-payload.json`]);
    await docker(["exec", "-u", "root", env.containerName, "chown", "www-data", "/tmp/acfb-payload.json"]);
    await wp(env.containerName, ["eval-file", "/var/www/html/wp-content/themes/acfb/tools/import.php", "/tmp/acfb-payload.json"]);
    await docker(["exec", "-u", "root", env.containerName, "rm", "-f", "/tmp/acfb-payload.json"]);
    await wp(env.containerName, ["rewrite", "flush", "--hard"]);
    await wp(env.containerName, ["cache", "flush"]).catch(() => undefined);

    // WordPress now holds exactly this design: future WP-edit syncs diff against its payload.
    await db.update(siteEnvironments).set({ designId, lastBuiltAt: new Date(), wpBaseline: null }).where(eq(siteEnvironments.id, envId));
    await setStep(envId, null, "content");
    return { pages: payload.pages.length, media: Object.keys(media).length };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Fetches every page through Traefik and checks it renders sections. */
export async function smokeCheck({ envId }: { envId: string }): Promise<{ checked: string[] }> {
  const { env } = await loadEnv(envId);
  await setStep(envId, "Checking pages");
  const d = env.designId ? await db.query.designs.findFirst({ where: eq(designs.id, env.designId) }) : undefined;
  const slugs = d?.spec?.pages.map((p) => p.slug) ?? ["home"];
  const checked: string[] = [];
  for (const slug of slugs) {
    const p = slug === "home" ? "/" : `/${slug}/`;
    const { stdout } = await run("curl", ["-s", "-w", "\n%{http_code}", "-H", `Host: ${env.host}:${SITES_PORT}`, `http://127.0.0.1:${SITES_PORT}${p}`], { timeoutMs: 30_000 });
    const code = stdout.slice(stdout.lastIndexOf("\n") + 1);
    if (code !== "200") throw new Error(`${p} returned HTTP ${code}`);
    if (!stdout.includes("data-section-id")) throw new Error(`${p} rendered no sections`);
    if (/Fatal error|There has been a critical error/.test(stdout)) throw new Error(`${p} has a PHP error`);
    checked.push(p);
  }
  await setStep(envId, null);
  return { checked };
}

/* ---------------- Deployments log ---------------- */

export async function startDeployment(input: { envId: string; designId: string; trigger: "build" | "restore" | "manual" }): Promise<string> {
  const { env } = await loadEnv(input.envId);
  const [row] = await db.insert(deployments).values({ environmentId: input.envId, designId: input.designId, fromCommit: env.themeCommit, trigger: input.trigger }).returning();
  return row!.id;
}

export async function finishDeployment(input: { deploymentId: string; ok: boolean; error?: string; toCommit?: string }) {
  await db
    .update(deployments)
    .set({ status: input.ok ? "success" : "failed", error: input.error ?? null, toCommit: input.toCommit ?? null, finishedAt: new Date() })
    .where(eq(deployments.id, input.deploymentId));
}

export async function setSiteStatus({ projectId, status }: { projectId: string; status: Site["status"] }) {
  await db.update(sites).set({ status }).where(eq(sites.projectId, projectId));
}

/* ---------------- Snapshots (restic → S3) ---------------- */

const BACKUP_BUCKET = "acfb-backups";
function resticEnv() {
  const pw = process.env.RESTIC_PASSWORD;
  if (!pw) throw new Error("RESTIC_PASSWORD is not set in .env");
  return {
    RESTIC_REPOSITORY: `s3:${process.env.S3_ENDPOINT ?? "http://localhost:9000"}/${BACKUP_BUCKET}`,
    RESTIC_PASSWORD: pw,
    AWS_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY ?? "",
    AWS_SECRET_ACCESS_KEY: process.env.S3_SECRET_KEY ?? "",
    AWS_DEFAULT_REGION: process.env.S3_REGION ?? "us-east-1",
  };
}
let resticReady: Promise<void> | undefined;
function ensureRestic() {
  resticReady ??= (async () => {
    await ensureBucket(BACKUP_BUCKET);
    const env = resticEnv();
    const exists = await run("restic", ["cat", "config"], { env }).then(() => true, () => false);
    if (!exists) await run("restic", ["init"], { env, secrets: [env.RESTIC_PASSWORD] });
  })().catch((e) => {
    resticReady = undefined;
    throw e;
  });
  return resticReady;
}

/** Stable working dir per environment, so restored paths are predictable. */
const workDir = (envId: string) => path.join(DATA, "snapwork", envId);

export async function takeSnapshot(input: { envId: string; reason: (typeof snapshots.$inferInsert)["reason"]; note?: string; actorId?: string | null; keepBusy?: boolean }): Promise<{ snapshotId: string }> {
  const { env } = await loadEnv(input.envId);
  await setStep(input.envId, `Snapshot (${input.reason.replace("_", " ")})`);
  await ensureRestic();
  const dir = workDir(input.envId);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  try {
    const { stdout: dump } = await docker(["exec", "-e", `MYSQL_PWD=${ROOT_PW()}`, MARIADB, "mariadb-dump", "-uroot", "--single-transaction", "--routines", env.dbName], { secrets: [ROOT_PW()] });
    writeFileSync(path.join(dir, "db.sql"), dump);
    await docker(["cp", `${env.containerName}:/var/www/html/wp-content`, path.join(dir, "wp-content")]);
    writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ envId: env.id, host: env.host, themeCommit: env.themeCommit, designId: env.designId, at: new Date().toISOString() }));
    const { stdout } = await run("restic", ["backup", dir, "--json", "--host", "acfb", "--tag", `env:${env.id}`, "--tag", `reason:${input.reason}`], { env: resticEnv(), timeoutMs: 600_000 });
    const summary = stdout
      .trim()
      .split("\n")
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .find((m) => m?.message_type === "summary");
    if (!summary?.snapshot_id) throw new Error("restic did not report a snapshot id");
    const [row] = await db
      .insert(snapshots)
      .values({
        environmentId: env.id,
        reason: input.reason,
        resticSnapshotId: summary.snapshot_id,
        themeCommit: env.themeCommit,
        designId: env.designId,
        wpBaseline: env.wpBaseline,
        sizeBytes: Math.min(2_000_000_000, Number(summary.total_bytes_processed ?? 0)),
        note: input.note ?? null,
        createdBy: input.actorId ?? null,
      })
      .returning();
    // Inside a longer operation (restore, build) keep the site marked busy for the UI.
    await setStep(input.envId, input.keepBusy ? "Working…" : null);
    return { snapshotId: row!.id };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function restoreSnapshot({ snapshotId }: { snapshotId: string }): Promise<{ designId: string | null }> {
  const snap = await db.query.snapshots.findFirst({ where: eq(snapshots.id, snapshotId) });
  if (!snap) throw new Error("Snapshot not found");
  const { env } = await loadEnv(snap.environmentId);
  await setStep(env.id, "Restoring snapshot");
  await ensureRestic();
  const target = path.join(os.tmpdir(), `acfb-restore-${randomUUID()}`);
  try {
    await run("restic", ["restore", snap.resticSnapshotId, "--target", target], { env: resticEnv(), timeoutMs: 600_000 });
    const root = path.join(target, workDir(env.id));
    if (!existsSync(path.join(root, "db.sql"))) throw new Error("Snapshot is missing db.sql");

    const q = env.dbName.replace(/[^a-zA-Z0-9_]/g, "");
    await mariadb(`DROP DATABASE IF EXISTS \`${q}\`; CREATE DATABASE \`${q}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    await docker(["exec", "-i", "-e", `MYSQL_PWD=${ROOT_PW()}`, MARIADB, "mariadb", "-uroot", q], { input: readFileSync(path.join(root, "db.sql")), secrets: [ROOT_PW()] });

    await docker(["exec", "-u", "root", env.containerName, "rm", "-rf", "/var/www/html/wp-content"]);
    await docker(["cp", path.join(root, "wp-content"), `${env.containerName}:/var/www/html/wp-content`]);
    await chownWpContent(env.containerName);
    await wp(env.containerName, ["cache", "flush"]).catch(() => undefined);
    // Older snapshots may predate the guards; live always comes back locked.
    if (env.name === "live") await relockLive(env);
    else {
      await installGuards(env.containerName, env.name);
      await markStagingChanged(env.containerName); // staging now differs from what was published
    }

    // WordPress is back to the snapshot: so is the WP-edit baseline (null for older snapshots).
    await db.update(siteEnvironments).set({ themeCommit: snap.themeCommit, designId: snap.designId, wpBaseline: snap.wpBaseline ?? null }).where(eq(siteEnvironments.id, env.id));
    await setStep(env.id, null);
    return { designId: snap.designId };
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
}

export async function auditSite(input: { projectId: string; action: string; actorId?: string | null; after?: unknown }) {
  const p = await db.query.projects.findFirst({ where: eq(projects.id, input.projectId) });
  if (!p) return;
  await writeAudit(db, { organizationId: p.organizationId, actorType: input.actorId ? "user" : "system", actorId: input.actorId ?? null, action: input.action, entityType: "project", entityId: p.id, after: input.after });
}

export async function latestDesignForBuild({ projectId }: { projectId: string }): Promise<string> {
  const p = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (p?.approvedDesignId) return p.approvedDesignId;
  const d = await db.query.designs.findFirst({ where: and(eq(designs.projectId, projectId), eq(designs.status, "ready")), orderBy: desc(designs.version) });
  if (!d) throw new Error("No approved design to build");
  return d.id;
}

/** Clears the "current step" label after a failed run (so the site doesn't look busy). */
export async function clearStep({ projectId }: { projectId: string }) {
  const s = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (s) await db.update(siteEnvironments).set({ currentStep: null }).where(eq(siteEnvironments.siteId, s.id));
}

/* ---------------- Launch: live environment + staging → live promotion (Phase 5) ---------------- */

/** Creates the live environment record (once). Host: {slug}.acfb.localhost */
export async function ensureLiveEnv({ projectId }: { projectId: string }): Promise<{ envId: string }> {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (!site) throw new Error("No site");
  let env = await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "live")) });
  if (!env) {
    const host = `${site.slug}.${BASE_DOMAIN}`;
    const short = site.slug.replace(/-/g, "_").slice(0, 40);
    [env] = await db
      .insert(siteEnvironments)
      .values({
        siteId: site.id,
        name: "live",
        host,
        url: `http://${host}:${SITES_PORT}`,
        containerName: `acfb-site-${site.slug}-live`,
        volumeName: `acfb_site_${short}_live`,
        dbName: `wp_${short}_live`.slice(0, 64),
        dbUser: `u_${short}_live`.slice(0, 32),
        dbPasswordEnc: encryptSecret(generatePassword()),
      })
      .returning();
  }
  return { envId: env!.id };
}

async function stagingAndLive(projectId: string) {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (!site) throw new Error("No site");
  const all = await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) });
  const staging = all.find((e) => e.name === "staging");
  const live = all.find((e) => e.name === "live");
  if (!staging || !live) throw new Error("Staging or live environment missing");
  return { site, staging, live };
}

/**
 * Copies staging → live: the database (loaded beside live, prepared, then swapped in atomically)
 * and only the changed wp-content files; ACF license; opens live to search engines. Live must be provisioned.
 */
export async function promoteToLive({ projectId }: { projectId: string }): Promise<{ designId: string | null; files: { copied: number; removed: number } }> {
  const { staging, live } = await stagingAndLive(projectId);
  // 1. Database: load staging's into a side database ("<live>_next") and prepare it there, while
  //    live keeps serving the old one. Only the final swap touches live (one atomic RENAME).
  const q = live.dbName.replace(/[^a-zA-Z0-9_]/g, "");
  const next = `${q}_next`.slice(0, 64);
  const old = `${q}_old`.slice(0, 64);
  const user = live.dbUser.replace(/[^a-zA-Z0-9_]/g, "");
  await setStep(live.id, "Copying database from staging");
  const { stdout: dump } = await docker(["exec", "-e", `MYSQL_PWD=${ROOT_PW()}`, MARIADB, "mariadb-dump", "-uroot", "--single-transaction", "--routines", staging.dbName], { secrets: [ROOT_PW()], timeoutMs: 900_000 });
  await mariadb(`DROP DATABASE IF EXISTS \`${next}\`; CREATE DATABASE \`${next}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL PRIVILEGES ON \`${next}\`.* TO '${user}'@'%'; FLUSH PRIVILEGES;`);
  await docker(["exec", "-i", "-e", `MYSQL_PWD=${ROOT_PW()}`, MARIADB, "mariadb", "-uroot", next], { input: dump, secrets: [ROOT_PW()], timeoutMs: 900_000 });

  // 2. Files: only what changed (a text fix copies a few files, not every photo).
  await setStep(live.id, "Copying changed files");
  const files = await syncWpContent(staging.containerName, live.containerName);

  // 3. Prepare the new database (WP-CLI pointed at it): live URLs, sign-outs, search engines, lock.
  await setStep(live.id, "Preparing the new version");
  const onNext = (args: string[]) => docker(["exec", "-u", "www-data", "-e", `WORDPRESS_DB_NAME=${next}`, live.containerName, "wp", "--path=/var/www/html", ...args], { timeoutMs: 900_000 });
  await onNext(["search-replace", staging.url, live.url, "--all-tables", "--skip-columns=guid", "--quiet"]);
  await onNext(["search-replace", staging.host, live.host, "--all-tables", "--skip-columns=guid", "--quiet"]);
  // The copied database carries staging's WordPress logins (and any pending one-click login
  // links): sign everyone out so staging sessions never count on live.
  await onNext([
    "eval",
    "WP_Session_Tokens::destroy_all_for_all_users(); global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '\\\\_transient\\\\_%acfb\\\\_login\\\\_%'\");",
  ]);
  await onNext(["option", "update", "blog_public", "1"]);
  await onNext(["option", "delete", "acfb_unlock_until"]).catch(() => undefined);

  // 4. Swap: live's tables move out and the new ones move in, in one atomic statement.
  await setStep(live.id, "Switching live to the new version");
  const tables = async (dbName: string) => {
    const { stdout } = await docker(
      ["exec", "-e", `MYSQL_PWD=${ROOT_PW()}`, MARIADB, "mariadb", "-uroot", "-N", "-B", "-e", `SELECT table_name FROM information_schema.tables WHERE table_schema = '${dbName}' AND table_type = 'BASE TABLE'`],
      { secrets: [ROOT_PW()] },
    );
    return stdout.split("\n").map((t) => t.trim()).filter((t) => /^[A-Za-z0-9_]+$/.test(t));
  };
  const [liveTables, nextTables] = [await tables(q), await tables(next)];
  if (!nextTables.length) throw new Error("The copied database is empty");
  const moves = [...liveTables.map((t) => `\`${q}\`.\`${t}\` TO \`${old}\`.\`${t}\``), ...nextTables.map((t) => `\`${next}\`.\`${t}\` TO \`${q}\`.\`${t}\``)];
  await mariadb(`DROP DATABASE IF EXISTS \`${old}\`; CREATE DATABASE \`${old}\`; RENAME TABLE ${moves.join(", ")}; DROP DATABASE \`${old}\`; DROP DATABASE \`${next}\`;`);

  if (process.env.ACF_PRO_KEY) {
    await wp(live.containerName, ["config", "set", "ACF_PRO_LICENSE", process.env.ACF_PRO_KEY, "--type=constant"], { secrets: [process.env.ACF_PRO_KEY] });
  }
  // The copied wp-content has staging's mu-plugins: make sure live is locked again.
  await setStep(live.id, "Locking live wp-admin");
  await relockLive(live);
  await wp(live.containerName, ["rewrite", "flush", "--hard"]);
  await wp(live.containerName, ["cache", "flush"]).catch(() => undefined);

  await db
    .update(siteEnvironments)
    .set({ designId: staging.designId, wpBaseline: staging.wpBaseline, themeCommit: staging.themeCommit, media: staging.media, lastBuiltAt: new Date(), steps: [...new Set([...live.steps, "plugins", "theme", "content", "promoted"])] })
    .where(eq(siteEnvironments.id, live.id));
  await setStep(live.id, null);
  return { designId: staging.designId, files };
}

/** md5 of every file in wp-content (path → hash). Caches and WP's upgrade scratch space are skipped. */
async function wpContentManifest(container: string): Promise<Map<string, string>> {
  const { stdout } = await docker(
    ["exec", container, "sh", "-c", "cd /var/www/html && find wp-content -type f ! -path 'wp-content/cache/*' ! -path 'wp-content/upgrade/*' -print0 | xargs -0 -r md5sum"],
    { timeoutMs: 900_000 },
  );
  const out = new Map<string, string>();
  for (const line of stdout.split("\n")) {
    const m = /^([0-9a-f]{32}) {2}(wp-content\/.+)$/.exec(line); // names md5sum had to escape (newlines…) are skipped
    if (m) out.set(m[2]!, m[1]!);
  }
  return out;
}

/**
 * Makes live's wp-content match staging's by copying only new/changed files and deleting files
 * staging no longer has. Unchanged photos are never copied again, so big sites publish fast.
 */
async function syncWpContent(from: string, to: string): Promise<{ copied: number; removed: number }> {
  for (const c of [from, to]) if (!/^[a-z0-9_.-]+$/.test(c)) throw new Error(`Bad container name: ${c}`);
  const [src, dst] = [await wpContentManifest(from), await wpContentManifest(to)];
  const changed = [...src].filter(([p, h]) => dst.get(p) !== h).map(([p]) => p);
  const removed = [...dst.keys()].filter((p) => !src.has(p));
  if (changed.length) {
    // tar stream straight from staging into live; the file list comes in on stdin (NUL-separated).
    await run("bash", ["-c", `set -o pipefail; docker exec -i ${from} tar -C /var/www/html --null -T - -cf - | docker exec -i -u www-data ${to} tar -C /var/www/html -xf -`], {
      input: changed.join("\0") + "\0",
      timeoutMs: 1_800_000,
    });
  }
  if (removed.length) {
    await docker(["exec", "-i", "-u", "www-data", to, "sh", "-c", "cd /var/www/html && xargs -0 -r rm -f --"], { input: removed.join("\0") + "\0", timeoutMs: 600_000 });
    await docker(["exec", "-u", "www-data", to, "sh", "-c", "cd /var/www/html && find wp-content -mindepth 2 -type d -empty -delete"]).catch(() => undefined);
  }
  return { copied: changed.length, removed: removed.length };
}

export async function setProjectLiveSite({ projectId, status }: { projectId: string; status: Site["status"] }) {
  await db.update(sites).set({ status }).where(eq(sites.projectId, projectId));
}

/** Env ids for the launch / publish workflows. */
export async function siteEnvIds({ projectId }: { projectId: string }): Promise<{ stagingId: string; liveId: string | null }> {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  if (!site) throw new Error("No site");
  const all = await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) });
  return { stagingId: all.find((e) => e.name === "staging")!.id, liveId: all.find((e) => e.name === "live")?.id ?? null };
}

/* ---------------- Plugin updates (staging only) ---------------- */

type PluginRow = { name: string; version: string; status: string; update?: string };

async function pluginList(container: string): Promise<PluginRow[]> {
  const { stdout } = await wp(container, ["plugin", "list", "--format=json", "--fields=name,version,status,update"]);
  return JSON.parse(stdout || "[]") as PluginRow[];
}

/**
 * Updates the plugins on staging (live is locked and never updates by itself): the platform stack
 * from Composer (newest versions, also used by later builds) and any other plugin from wordpress.org.
 * The workflow snapshots staging first, checks the site after and restores it if it broke.
 */
export async function updateStagingPlugins({ projectId }: { projectId: string }): Promise<{ changes: string[]; warnings: string[] }> {
  const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
  const staging = site ? await db.query.siteEnvironments.findFirst({ where: and(eq(siteEnvironments.siteId, site.id), eq(siteEnvironments.name, "staging")) }) : undefined;
  if (!staging) throw new Error("No staging site");
  await setStep(staging.id, "Updating plugins");
  const before = await pluginList(staging.containerName);
  const warnings: string[] = [];

  const bundle = await ensurePluginBundle(true);
  for (const p of bundle) {
    await docker(["exec", "-u", "root", staging.containerName, "rm", "-rf", `/var/www/html/wp-content/plugins/${p}`]);
    await docker(["cp", path.join(PLUGIN_DIR, "plugins", p), `${staging.containerName}:/var/www/html/wp-content/plugins/${p}`]);
  }
  await chownWpContent(staging.containerName, "wp-content/plugins");
  const others = before.filter((p) => !bundle.includes(p.name) && p.status !== "must-use" && p.status !== "dropin" && p.update === "available").map((p) => p.name);
  if (others.length) {
    await wp(staging.containerName, ["plugin", "update", ...others]).catch((e: Error) => warnings.push(`Some plugins could not be updated: ${e.message.slice(0, 200)}`));
  }
  await wp(staging.containerName, ["core", "update-db"]).catch(() => undefined);
  await installGuards(staging.containerName, "staging");
  await wp(staging.containerName, ["cache", "flush"]).catch(() => undefined);

  const after = await pluginList(staging.containerName);
  const changes = after
    .map((a) => ({ a, b: before.find((b) => b.name === a.name) }))
    .filter(({ a, b }) => b && b.version !== a.version)
    .map(({ a, b }) => `${a.name} ${b!.version} → ${a.version}`);
  await setStep(staging.id, null);
  return { changes, warnings };
}
