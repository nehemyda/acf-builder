/**
 * Keeps edits made by hand in WP admin (docs: CLAUDE.md "Site operations").
 *
 * The platform rebuilds a site's content from the Design Spec (AI agent edit, rebuild, publish
 * staging → live). Before any of those, syncWpEdits() reads the ACF content back from each
 * environment (theme tools/export.php — read-only), merges what changed since the last import or
 * sync into the design (packages/acf-compiler mergeWpEdits, a three-way merge), and saves the
 * result as a new design version ("manual_edit"). The caller then imports that design, so nothing
 * an editor typed in WordPress is lost.
 *
 * Read-only for WordPress: no snapshot needed here; the import that follows takes its own.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { assetAlts, mergeWpEdits, same, specToPayload, THEME_DIR, type SyncChange, type WpBaseline, type WpExport } from "@acfb/acf-compiler";
import { assets, db, designs, desc, eq, max, projects, siteEnvironments, sites, writeAudit } from "@acfb/db";
import { validateSpec, type DesignSpec } from "@acfb/design-spec";
import { putObject } from "../storage";
import { docker, wp } from "./exec";

type Env = typeof siteEnvironments.$inferSelect;
const EXPORT_PHP = path.join(THEME_DIR, "tools", "export.php");

export interface SyncResult {
  /** New design version holding the merged edits (null = nothing changed in WordPress). */
  designId: string | null;
  version: number | null;
  changes: (SyncChange & { env: string })[];
  warnings: string[];
  /** Environments whose WordPress had edits. */
  editedEnvs: string[];
}

async function isRunning(container: string) {
  const { stdout } = await docker(["inspect", "-f", "{{.State.Running}}", container]).catch(() => ({ stdout: "false" }));
  return stdout.trim() === "true";
}

/** Runs the (read-only) export tool. Copied in each time so it works on sites built before it existed. */
async function evalExport(env: Env, args: string[] = []): Promise<unknown> {
  await docker(["cp", EXPORT_PHP, `${env.containerName}:/tmp/acfb-export.php`]);
  await docker(["exec", "-u", "root", env.containerName, "chown", "www-data", "/tmp/acfb-export.php"]);
  try {
    const { stdout } = await wp(env.containerName, ["eval-file", "/tmp/acfb-export.php", ...args], { timeoutMs: 120_000 });
    const start = stdout.indexOf("{");
    if (start < 0) throw new Error(`Export returned no JSON: ${stdout.slice(0, 200)}`);
    return JSON.parse(stdout.slice(start));
  } finally {
    await docker(["exec", "-u", "root", env.containerName, "rm", "-f", "/tmp/acfb-export.php"]).catch(() => undefined);
  }
}

export async function exportWp(env: Env): Promise<WpExport> {
  return (await evalExport(env)) as WpExport;
}

/** Images picked in WP admin that the platform doesn't have: copy them into our storage as assets. */
async function importAttachments(env: Env, ids: number[], project: typeof projects.$inferSelect) {
  const out = new Map<number, { assetId: string; alt: string }>();
  if (!ids.length) return out;
  const info = (await evalExport(env, ["attachments", ...ids.map(String)])) as Record<string, { alt: string; mime: string; file: string; name: string }>;
  const tmp = path.join(os.tmpdir(), `acfb-sync-${randomUUID()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    for (const id of ids) {
      const a = info[String(id)];
      if (!a?.file || !/^image\//.test(a.mime)) continue;
      const ext = path.extname(a.name) || ".jpg";
      const local = path.join(tmp, `${id}${ext}`);
      await docker(["cp", `${env.containerName}:${a.file}`, local]);
      const bytes = new Uint8Array(readFileSync(local));
      const storageKey = `org/${project.organizationId}/projects/${project.id}/wordpress/${randomUUID()}${ext}`;
      await putObject(storageKey, bytes, a.mime);
      const [row] = await db
        .insert(assets)
        .values({
          organizationId: project.organizationId,
          projectId: project.id,
          kind: "upload",
          tag: "wordpress",
          fileName: a.name.slice(0, 120),
          storageKey,
          mime: a.mime,
          bytes: bytes.byteLength,
          sourceMeta: { provider: "wordpress", env: env.name, attachmentId: id },
        })
        .returning({ id: assets.id });
      out.set(id, { assetId: row!.id, alt: a.alt });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return out;
}

/** Replaces "wp:<id>" placeholders and fills empty alt texts. */
function resolveImages(spec: DesignSpec, imported: Map<number, { assetId: string; alt: string }>, knownAlts: Record<string, string>) {
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.assetId === "string" && "alt" in o) {
        const m = /^wp:(\d+)$/.exec(o.assetId);
        if (m) {
          const hit = imported.get(Number(m[1]));
          if (hit) {
            o.assetId = hit.assetId;
            if (!o.alt) o.alt = hit.alt;
          } else delete o.assetId; // not an image we could copy: falls back to the placeholder text
        }
        if (!o.alt) o.alt = (typeof o.assetId === "string" && knownAlts[o.assetId]) || "Photo";
        if (!o.assetId && !o.query) o.query = String(o.alt).slice(0, 80);
      }
      Object.values(o).forEach(walk);
    }
  };
  walk(spec);
  if (spec.site.logoAssetId?.startsWith("wp:")) {
    const hit = imported.get(Number(spec.site.logoAssetId.slice(3)));
    spec.site.logoAssetId = hit?.assetId;
  }
}

/** An edit that doesn't validate is not applied (the design's version of that section is kept). */
function keepValidSections(merged: DesignSpec, target: DesignSpec, warnings: string[]): DesignSpec | null {
  let v = validateSpec(JSON.parse(JSON.stringify(merged)));
  if (v.ok && v.spec) return v.spec;
  const bad = new Set((v.issues ?? []).map((i) => i.path).filter(Boolean));
  const out = JSON.parse(JSON.stringify(merged)) as DesignSpec;
  out.pages.forEach((p, pi) => {
    p.sections.forEach((s, si) => {
      if ([...bad].some((b) => b.startsWith(`pages.${pi}.sections.${si}`))) {
        const orig = target.pages.find((x) => x.slug === p.slug)?.sections.find((x) => x.id === s.id);
        warnings.push(`${p.title}: an edit made in WordPress couldn't be used (${(v.issues ?? []).find((i) => i.path.startsWith(`pages.${pi}.sections.${si}`))?.message}); the design's version is kept.`);
        if (orig) p.sections[si] = orig;
        else p.sections.splice(si, 1);
      }
    });
  });
  v = validateSpec(JSON.parse(JSON.stringify(out)));
  return v.ok && v.spec ? v.spec : null;
}

/**
 * Merges edits made in WP admin (staging and live) into the project's design.
 * Returns the new design version, or designId null when WordPress has no edits.
 */
export async function syncWpEdits(input: { projectId: string; actorId?: string | null; reason: string }): Promise<SyncResult> {
  const none: SyncResult = { designId: null, version: null, changes: [], warnings: [], editedEnvs: [] };
  const project = await db.query.projects.findFirst({ where: eq(projects.id, input.projectId) });
  const site = project ? await db.query.sites.findFirst({ where: eq(sites.projectId, project.id) }) : undefined;
  if (!project || !site) return none;
  const envs = (await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) }))
    .filter((e) => e.designId && e.steps.includes("content"))
    .sort((a) => (a.name === "live" ? -1 : 1)); // live first: what visitors see
  if (!envs.length) return none;

  const targetId = project.approvedDesignId ?? envs.find((e) => e.name === "staging")?.designId;
  const target = targetId ? await db.query.designs.findFirst({ where: eq(designs.id, targetId) }) : undefined;
  if (!target?.spec) return none;

  let spec = JSON.parse(JSON.stringify(target.spec)) as DesignSpec;
  const changes: SyncResult["changes"] = [];
  const warnings: string[] = [];
  const editedEnvs: string[] = [];
  const exports = new Map<string, WpExport>();
  // Alt texts we know for each photo (newest design first), for images re-picked in WP admin.
  const knownAlts: Record<string, string> = {};
  for (const d of await db.query.designs.findMany({ where: eq(designs.projectId, project.id), orderBy: desc(designs.version), limit: 15 })) {
    if (d.spec) for (const [id, alt] of Object.entries(assetAlts(d.spec))) knownAlts[id] ??= alt;
  }

  for (const env of envs) {
    if (!(await isRunning(env.containerName))) {
      warnings.push(`The ${env.name} site isn't running, so its WordPress edits couldn't be checked.`);
      continue;
    }
    const wpNow = await exportWp(env);
    exports.set(env.id, wpNow);
    let base = env.wpBaseline as WpBaseline | null;
    if (!base) {
      const d = await db.query.designs.findFirst({ where: eq(designs.id, env.designId!) });
      if (!d?.spec) continue;
      base = specToPayload(d.spec, env.media);
    }
    const r = mergeWpEdits({ base, target: spec, wp: wpNow, media: env.media });
    warnings.push(...r.warnings.map((w) => (envs.length > 1 ? `${env.name}: ${w}` : w)));
    if (!r.changes.length) continue;
    editedEnvs.push(env.name);
    changes.push(...r.changes.map((c) => ({ ...c, env: env.name })));
    spec = r.spec;
    if (r.newAttachments.length) {
      const imported = await importAttachments(env, r.newAttachments, project);
      // This environment already has these files: record them so it doesn't upload them again.
      const media = { ...env.media };
      for (const [att, { assetId }] of imported) media[assetId] = att;
      await db.update(siteEnvironments).set({ media }).where(eq(siteEnvironments.id, env.id));
      env.media = media;
      resolveImages(spec, imported, knownAlts);
    } else {
      resolveImages(spec, new Map(), knownAlts);
    }
  }

  // Edits already in the design (e.g. seen again after a snapshot restore): nothing new to save.
  if (changes.length && same(spec, target.spec)) changes.length = 0;

  if (!changes.length) {
    // Nothing edited: still remember what WordPress holds, so future diffs stay exact.
    for (const env of envs) if (exports.has(env.id)) await db.update(siteEnvironments).set({ wpBaseline: exports.get(env.id) }).where(eq(siteEnvironments.id, env.id));
    return { ...none, warnings };
  }

  const valid = keepValidSections(spec, target.spec, warnings);
  if (!valid) throw new Error(`Edits made in WordPress couldn't be merged into the design: ${warnings.slice(-3).join(" ")}`);

  const [{ v } = { v: 0 }] = await db.select({ v: max(designs.version) }).from(designs).where(eq(designs.projectId, project.id));
  const version = (v ?? 0) + 1;
  const [row] = await db
    .insert(designs)
    .values({
      projectId: project.id,
      version,
      spec: valid,
      source: "manual_edit",
      parentDesignId: target.id,
      status: "ready",
      issues: warnings.map((message) => ({ level: "warning" as const, path: "wordpress", message })),
      createdBy: input.actorId ?? null,
    })
    .returning({ id: designs.id });

  await db
    .update(projects)
    .set({ currentDesignId: row!.id, ...(project.approvedDesignId ? { approvedDesignId: row!.id } : {}) })
    .where(eq(projects.id, project.id));
  // Each environment's WordPress now matches the design for everything it had edited.
  for (const env of envs) if (exports.has(env.id)) await db.update(siteEnvironments).set({ wpBaseline: exports.get(env.id) }).where(eq(siteEnvironments.id, env.id));

  await writeAudit(db, {
    organizationId: project.organizationId,
    actorType: "system",
    actorId: null,
    action: "site.wp_edits_synced",
    entityType: "project",
    entityId: project.id,
    after: { designId: row!.id, version, changes: changes.slice(0, 40).map((c) => `${c.env}: ${c.summary}`) },
    meta: { reason: input.reason, requestedBy: input.actorId ?? null, warnings, editedEnvs },
  });
  return { designId: row!.id, version, changes, warnings, editedEnvs };
}

/**
 * Read-only: the page text / photo edits made in staging wp-admin that the next sync would merge
 * (shown in "What will be published"). Saves nothing.
 */
export async function previewStagingEdits({ projectId }: { projectId: string }): Promise<string[]> {
  const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  const site = project ? await db.query.sites.findFirst({ where: eq(sites.projectId, project.id) }) : undefined;
  if (!project || !site) return [];
  const env = (await db.query.siteEnvironments.findMany({ where: eq(siteEnvironments.siteId, site.id) })).find((e) => e.name === "staging");
  if (!env?.designId || !(await isRunning(env.containerName))) return [];
  const targetId = project.approvedDesignId ?? env.designId;
  const target = await db.query.designs.findFirst({ where: eq(designs.id, targetId) });
  const own = targetId === env.designId ? target : await db.query.designs.findFirst({ where: eq(designs.id, env.designId) });
  if (!target?.spec || !own?.spec) return [];
  const base = (env.wpBaseline as WpBaseline | null) ?? specToPayload(own.spec, env.media);
  const r = mergeWpEdits({ base, target: target.spec, wp: await exportWp(env), media: env.media });
  return r.changes.map((c) => c.summary).slice(0, 30);
}
