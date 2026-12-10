import { notFound } from "next/navigation";
import type { Answers } from "@acfb/industries";
import { db, eq, organizations, projects, withDbContext } from "@acfb/db";
import { readBrand } from "@/lib/brand";
import { CCFormWizard } from "@/components/cc-form/wizard";
import { getDraft } from "@/lib/forms";
import { currentGrant, intakeOrg } from "@/lib/intake";
import { StartForm } from "./start-form";

/** White label: the browser tab shows the partner's brand, not ACF Builder. */
export async function generateMetadata({ params }: PageProps<"/start/[org]">) {
  const org = await intakeOrg((await params).org);
  if (!org) return { title: "Start your website" };
  const s = await withDbContext({ orgId: org.id }, () => db.query.organizations.findFirst({ columns: { settings: true }, where: eq(organizations.id, org.id) }));
  return { title: { absolute: `Start your website · ${readBrand(s?.settings).name ?? org.name}` } };
}
export const dynamic = "force-dynamic";

/** Public CC form: no login. Step 0 asks who you are; then the full form, saved as you go. */
export default async function StartPage({ params }: PageProps<"/start/[org]">) {
  const { org: slug } = await params;
  const org = await intakeOrg(slug);
  if (!org) notFound();

  const brand = readBrand(
    (await withDbContext({ orgId: org.id }, () => db.query.organizations.findFirst({ columns: { settings: true }, where: eq(organizations.id, org.id) })))?.settings,
  );
  const grant = await currentGrant(org.id);
  const draft = grant
    ? await withDbContext({ orgId: org.id }, async () => {
        const p = await db.query.projects.findFirst({ where: eq(projects.id, grant.projectId) });
        if (!p || p.status !== "draft") return null;
        const d = await getDraft(p.id);
        return d ? { project: p, answers: d.data as Answers } : null;
      })
    : null;

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
      <div className="mb-8">
        <p className="text-sm font-medium text-primary" style={brand.color ? { color: brand.color } : undefined}>
          {brand.name ?? org.name}
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{draft ? draft.project.name : "Start your website"}</h1>
        {draft && (
          <p className="mt-2 text-sm text-muted">
            Order ID <span className="font-mono text-foreground">{draft.project.orderId}</span> — quote it if you contact us
            {brand.supportEmail ? (
              <>
                {" "}
                at{" "}
                <a href={`mailto:${brand.supportEmail}`} className="text-primary hover:underline">
                  {brand.supportEmail}
                </a>
              </>
            ) : null}
            .
          </p>
        )}
        <p className="mt-2 max-w-2xl text-muted">
          {draft
            ? "Tell us about your business. Your answers save automatically — you can close this page and continue later from the link we emailed you."
            : "Answer a few questions about your business and we'll design and build your website. It takes about 15 minutes; you can stop and continue later."}
        </p>
      </div>
      {draft ? <CCFormWizard projectId={draft.project.id} initialAnswers={draft.answers} reviewNotes={[]} mode="guest" /> : <StartForm org={org.slug} />}
    </div>
  );
}
