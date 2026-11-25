/**
 * Dev helper: re-fill missing photos on a project's latest design. Then rebuild the site
 * through the project workflow ("Rebuild site" in the admin, or the temporal CLI update).
 *   pnpm --filter @acfb/worker exec tsx --env-file=../../.env scripts/refill-photos.mts <projectId>
 */
import { db, designs, eq, desc } from "@acfb/db";
import { fillDesignPhotos } from "../src/design-activities.ts";

const [projectId] = process.argv.slice(2);
if (!projectId) throw new Error("usage: refill-photos.mts <projectId>");
const d = await db.query.designs.findFirst({ where: eq(designs.projectId, projectId), orderBy: desc(designs.createdAt) });
if (!d) throw new Error("No design");
console.log("photos:", await fillDesignPhotos({ designId: d.id }));
process.exit(0);
