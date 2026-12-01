import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { assets, db, withDbContext, writeAudit } from "@acfb/db";
import { guestProject } from "@/lib/intake";
import { getAccessibleProject, getCurrentUser } from "@/lib/session";
import { putObject } from "@/lib/storage";
import { EDITABLE_STATUSES } from "@/lib/forms";
import { isStaff } from "@acfb/shared";

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED = /^(image\/(png|jpeg|webp|gif|svg\+xml)|application\/pdf)$/;

export async function POST(req: Request, ctx: RouteContext<"/api/projects/[id]/assets">) {
  const u = await getCurrentUser();
  const { id } = await ctx.params;
  // Public form (no account yet): the signed intake cookie grants uploads to its own draft.
  if (!u) {
    const gp = await guestProject(id);
    if (!gp) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    return withDbContext({ orgId: gp.organizationId }, () => upload(req, gp, null));
  }
  const p = await getAccessibleProject(u, id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Staff can edit the content (and its files) at any stage; clients only while the form is open.
  if (!isStaff(u.role) && !(EDITABLE_STATUSES as readonly string[]).includes(p.status)) {
    return NextResponse.json({ error: "Uploads are locked while the form is in review" }, { status: 409 });
  }

  return upload(req, p, u.id);
}

async function upload(req: Request, p: { id: string; organizationId: string }, userId: string | null) {
  const form = await req.formData();
  const file = form.get("file");
  const tag = typeof form.get("tag") === "string" ? String(form.get("tag")) : null;
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File is larger than 15 MB" }, { status: 413 });
  if (!ALLOWED.test(file.type)) return NextResponse.json({ error: `File type ${file.type || "unknown"} is not allowed` }, { status: 415 });

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80);
  const key = `org/${p.organizationId}/projects/${p.id}/${randomUUID()}-${safeName}`;
  await putObject(key, new Uint8Array(await file.arrayBuffer()), file.type);

  const [row] = await db
    .insert(assets)
    .values({
      organizationId: p.organizationId,
      projectId: p.id,
      kind: "upload",
      tag,
      fileName: file.name,
      storageKey: key,
      mime: file.type,
      bytes: file.size,
      uploadedBy: userId,
    })
    .returning();
  if (!row) return NextResponse.json({ error: "Save failed" }, { status: 500 });

  await writeAudit(db, {
    organizationId: p.organizationId,
    actorType: userId ? "user" : "system",
    actorId: userId,
    action: "asset.uploaded",
    entityType: "project",
    entityId: p.id,
    after: { assetId: row.id, fileName: file.name, mime: file.type, bytes: file.size },
    meta: userId ? undefined : { source: "public_form" },
  });

  return NextResponse.json({ id: row.id, name: file.name, mime: file.type });
}
