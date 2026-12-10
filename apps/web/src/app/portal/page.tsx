import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { db, formSubmissions, organizations, projects, siteEnvironments, sites, and, desc, eq, inArray } from "@acfb/db";
import { readBrand } from "@/lib/brand";
import { designSpeedFor } from "@acfb/db/settings";
import { getIndustry } from "@acfb/industries";
import { Button, Card, Input, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { requireClient } from "@/lib/session";
import { ClientSteps, clientNext, NextAction } from "@/components/client-steps";
import { buildTotal, stageTimes } from "@/lib/eta";
import { timeAgo } from "@/lib/utils";
import { createProject } from "./actions";

export const metadata = { title: "My websites" };

export default async function PortalHome() {
  const u = await requireClient();
  const rows = await db
    .select({ p: projects, completeness: formSubmissions.completeness })
    .from(projects)
    .leftJoin(formSubmissions, and(eq(formSubmissions.projectId, projects.id), eq(formSubmissions.isDraft, true)))
    .where(and(eq(projects.organizationId, u.organizationId), eq(projects.clientId, u.clientId)))
    .orderBy(desc(projects.updatedAt));

  // Live addresses, and typical times for the steps the system is running.
  const ids = rows.map((r) => r.p.id);
  const [envs, times, org] = await Promise.all([
    ids.length
      ? db
          .select({ projectId: sites.projectId, url: siteEnvironments.url })
          .from(siteEnvironments)
          .innerJoin(sites, eq(sites.id, siteEnvironments.siteId))
          .where(and(inArray(sites.projectId, ids), eq(siteEnvironments.name, "live")))
      : Promise.resolve([]),
    stageTimes(u.organizationId),
    db.query.organizations.findFirst({ columns: { settings: true }, where: eq(organizations.id, u.organizationId) }),
  ]);
  const brand = readBrand(org?.settings);
  const etaMin = async (p: (typeof rows)[number]["p"]) => {
    if (p.status === "design_generating" || p.status === "approved") return Math.ceil(times.design[(await designSpeedFor(p.id)).speed] / 60);
    if (["design_approved", "provisioning", "building", "qa"].includes(p.status)) return Math.ceil(buildTotal(times) / 60);
    return null;
  };
  const cards = await Promise.all(
    rows.map(async (r) => ({ ...r, next: clientNext(r.p, { liveUrl: envs.find((e) => e.projectId === r.p.id)?.url, etaMin: await etaMin(r.p) }) })),
  );
  const yourTurn = cards.filter((c) => c.next.yourTurn);

  return (
    <>
      <PageHeader
        title={`Welcome, ${u.name}`}
        subtitle={yourTurn.length ? `${yourTurn.length} website${yourTurn.length === 1 ? " needs" : "s need"} something from you.` : "Track your website projects and fill in your content."}
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ p, completeness, next }) => (
          <Card key={p.id} className={`flex h-full flex-col gap-4 p-5 ${next.yourTurn ? "ring-2 ring-primary/30" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/portal/projects/${p.id}`} className="font-semibold hover:text-primary hover:underline">
                  {p.name}
                </Link>
                <div className="text-xs text-muted">
                  <span className="font-mono">{p.orderId}</span> · {getIndustry(p.industry)?.label ?? "Industry not chosen yet"}
                </div>
              </div>
              <StatusBadge status={p.status} />
            </div>
            <ClientSteps status={p.status} />
            <NextAction next={next} />
            {(p.status === "draft" || p.status === "changes_requested") && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-muted">
                  <span>Form completeness</span>
                  <span>{completeness ?? 0}%</span>
                </div>
                <ProgressBar value={completeness ?? 0} />
              </div>
            )}
            <div className="mt-auto flex items-center justify-between text-xs text-muted">
              <span>Updated {timeAgo(p.updatedAt)}</span>
              <Link href={`/portal/projects/${p.id}`} className="inline-flex items-center gap-1 hover:text-foreground">
                Details <ArrowRight size={14} />
              </Link>
            </div>
          </Card>
        ))}

        {/* One website per client: the form to start one shows only before the first. A second website is a separate order. */}
        {rows.length === 0 ? (
        <Card className="border-dashed p-5">
            <form action={createProject} className="flex h-full flex-col gap-3">
              <div className="flex items-center gap-2 font-semibold">
                <Plus size={18} /> Start a new website
              </div>
              <p className="text-sm text-muted">Give it a name — usually your business name.</p>
              <Input name="name" placeholder="e.g. Bright Smile Dental" required minLength={2} maxLength={80} />
              <Button type="submit" className="mt-auto">
                Start content form
              </Button>
            </form>
          </Card>
        ) : (
          <Card className="border-dashed p-5 text-sm text-muted">
            <div className="font-semibold text-foreground">Need another website?</div>
            <p className="mt-1">
              Each website is a separate order. Contact us and we&apos;ll set it up for you
              {brand.supportEmail || brand.supportPhone ? ": " : "."}
              {brand.supportEmail && (
                <a href={`mailto:${brand.supportEmail}`} className="font-medium text-primary hover:underline">
                  {brand.supportEmail}
                </a>
              )}
              {brand.supportEmail && brand.supportPhone && " · "}
              {brand.supportPhone && (
                <a href={`tel:${brand.supportPhone}`} className="font-medium text-primary hover:underline">
                  {brand.supportPhone}
                </a>
              )}
            </p>
          </Card>
        )}
      </div>
    </>
  );
}
