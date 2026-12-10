import { randomUUID } from "node:crypto";
import "server-only";
import { NextResponse } from "next/server";
import { assets, db, withDbContext } from "@acfb/db";
import { canCommentNow, type Actor } from "@/lib/review-core";
import { getGuest, resolveReviewLink } from "@/lib/review-links";
import { getAccessibleProject, getCurrentUser } from "@/lib/session";
import { putObject } from "@/lib/storage";

/**
 * Files attached to a design comment (markup.io-style 📎). Signed-in users send `projectId`;
 * guests on a public review link send `token` (their link + saved name/email are checked).
 * Stored as project assets with tag "comment"; the comment itself references them on save.
 */
const MAX_COMMENT_FILE = 10 * 1024 * 1024;
// No SVG: it can carry script.
const ALLOWED = /^(image\/(png|jpeg|webp|gif)|application\/pdf)$/;

/** Shared by /api/comment-files (signed-in users) and /r/<token>/files (guests: their cookie is scoped to /r). */
export async function handleCommentUpload(req: Request, linkToken?: string) {
  const form = await req.formData();
  const file = form.get("file");
  const token = linkToken ?? null;
  const projectId = typeof form.get("projectId") === "string" ? String(form.get("projectId")) : null;
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_COMMENT_FILE) return NextResponse.json({ error: "Files can be up to 10 MB." }, { status: 413 });
  if (!ALLOWED.test(file.type)) return NextResponse.json({ error: "Attach an image (PNG, JPG, WebP, GIF) or a PDF." }, { status: 415 });

  // Who is uploading, and into which project.
  let actor: Actor;
  let project: NonNullable<Awaited<ReturnType<typeof getAccessibleProject>>>;
  let orgId: string;
  if (token) {
    const r = await resolveReviewLink(token);
    if (!r.ok) return NextResponse.json({ error: "This review link is no longer valid." }, { status: 404 });
    const guest = await getGuest(r.link.id);
    if (!guest) return NextResponse.json({ error: "Please enter your name and email first." }, { status: 401 });
    actor = { kind: "guest", linkId: r.link.id, name: guest.name, email: guest.email };
    project = r.project;
    orgId = r.link.organizationId;
  } else {
    const u = await getCurrentUser();
    if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    const p = projectId && /^[0-9a-f-]{36}$/i.test(projectId) ? await getAccessibleProject(u, projectId) : null;
    if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
    actor = { kind: "user", u };
    project = p;
    orgId = p.organizationId;
  }
  const allowed = canCommentNow(actor, project);
  if (!allowed.ok) return NextResponse.json({ error: allowed.error }, { status: 409 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80) || "file";
  const key = `org/${orgId}/projects/${project.id}/comments/${randomUUID()}-${safeName}`;
  await putObject(key, bytes, file.type);

  const [row] = await withDbContext({ orgId }, () =>
    db
      .insert(assets)
      .values({
        organizationId: orgId,
        projectId: project.id,
        kind: "upload",
        tag: "comment",
        fileName: file.name.slice(0, 200),
        storageKey: key,
        mime: file.type,
        bytes: file.size,
        uploadedBy: actor.kind === "user" ? actor.u.id : null,
        sourceMeta: actor.kind === "guest" ? { reviewLinkId: actor.linkId, guestEmail: actor.email.toLowerCase() } : { comment: true },
      })
      .returning({ id: assets.id }),
  );
  if (!row) return NextResponse.json({ error: "Save failed" }, { status: 500 });
  return NextResponse.json({ assetId: row.id, name: file.name, mime: file.type, bytes: file.size });
}
