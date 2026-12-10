/**
 * Dev: shows which edits made in WP admin the next sync would merge — read-only, saves nothing.
 *   pnpm --filter @acfb/worker exec tsx --env-file=../../.env scripts/wp-sync-check.mts <projectId>
 */
import { mergeWpEdits, specToPayload, type WpBaseline } from "@acfb/acf-compiler";
import { db, designs, eq, pool, projects, siteEnvironments, sites } from "@acfb/db";
import { exportWp } from "../src/sites/sync.ts";

const projectId = process.argv[2];
if (!projectId) throw new Error("usage: wp-sync-check.mts <projectId>");
const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
const site = await db.query.sites.findFirst({ where: eq(sites.projectId, projectId) });
if (!project || !site) throw new Error("No project/site");
const target = await db.query.designs.findFirst({ where: eq(designs.id, project.approvedDesignId!) });
for (const env of await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) })) {
  if (!env.designId) continue;
  const d = await db.query.designs.findFirst({ where: eq(designs.id, env.designId) });
  const base = (env.wpBaseline as WpBaseline | null) ?? specToPayload(d!.spec!, env.media);
  const r = mergeWpEdits({ base, target: target!.spec!, wp: await exportWp(env), media: env.media });
  console.log(`\n[${env.name}] baseline: ${env.wpBaseline ? "last sync" : `import of v${d!.version}`}`);
  console.log(r.changes.length ? r.changes.map((c) => `  • ${c.summary}`).join("\n") : "  no edits in WordPress");
  if (r.warnings.length) console.log(r.warnings.map((w) => `  ! ${w}`).join("\n"));
  if (r.newAttachments.length) console.log(`  new images from WordPress: ${r.newAttachments.join(", ")}`);
}
await pool.end();
