import { UserRound } from "lucide-react";
import { db, memberships, organizations, user, and, asc, eq, ne } from "@acfb/db";
import { readSettings } from "@acfb/db/settings";
import { isAdmin, ROLE_LABELS } from "@acfb/shared";
import { AgencyApprovalToggle } from "@/components/approval-toggle";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CopyId } from "@/components/copy-id";
import { AgencyDesignSpeed } from "@/components/design-speed";
import { IntakeSettings } from "@/components/intake-settings";
import { Badge, Card, PageHeader } from "@/components/ui";
import { readBrand } from "@/lib/brand";
import { stageTimes } from "@/lib/eta";
import { partnerPath } from "@/lib/ids";
import { readIntakeSettings } from "@/lib/intake";
import { partnerScope } from "@/lib/partner";
import { timeAgo } from "@/lib/utils";
import { PidEditor } from "../../pid-form";
import { AddLoginForm, LoginActions, PartnerProfileForm } from "../../settings-forms";

export const metadata = { title: "Partner settings" };
export const dynamic = "force-dynamic";

/**
 * Settings of one partner: profile and white-label brand, defaults for its websites, the public
 * CC form, and the team. Admins manage their own partner; a super admin can open any partner and
 * edit its PID, name and brand (the rest is read-only there).
 */
export default async function PartnerSettingsPage({ params }: PageProps<"/admin/partners/[pid]/settings">) {
  const { pid: pidParam } = await params;
  const { u, org, own, read } = await partnerScope(pidParam, "/settings");
  const pid = org.pid;
  const editOwn = own && isAdmin(u.role);
  const editProfile = editOwn || u.role === "super_admin";

  const { row, times, team } = await read(async () => {
    const [row] = await db.select().from(organizations).where(eq(organizations.id, org.id)).limit(1);
    const team = await db
      .select({ membershipId: memberships.id, userId: user.id, name: user.name, email: user.email, role: memberships.role, since: memberships.createdAt })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(memberships.organizationId, org.id), ne(memberships.role, "client")))
      .orderBy(asc(memberships.createdAt));
    return { row, times: await stageTimes(org.id), team };
  });
  const s = readSettings(row?.settings);
  const brand = readBrand(row?.settings);
  const intake = readIntakeSettings(row?.settings);
  const formUrl = `${process.env.APP_URL ?? "http://localhost:3000"}/start/${pid}`;
  const name = row?.name ?? org.name;

  return (
    <>
      <Breadcrumbs
        items={[
          ...(u.role === "super_admin" ? [{ label: "Partners", href: "/admin/partners" }] : []),
          { label: own ? "Clients" : `${name} (${pid})`, href: partnerPath(pid) },
          { label: "Settings" },
        ]}
      />
      <PageHeader
        title={own ? "Partner settings" : `${name} — settings`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {u.role === "super_admin" ? <PidEditor orgId={org.id} pid={pid} /> : <CopyId id={pid} label="PID" />}
            <span>{own ? name : "Super admin view: you can edit the PID, name and brand. Defaults and team belong to the partner."}</span>
          </span>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="mb-4 font-semibold">Profile &amp; brand</h2>
            <PartnerProfileForm orgId={org.id} name={name} brand={brand} canEdit={editProfile} />
          </Card>

          <Card className="p-6">
            <h2 className="font-semibold">Public CC form</h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              Put this link on the partner&apos;s website. New clients fill in the form without an account; each submission becomes a client and order of this
              partner.
            </p>
            <IntakeSettings url={formUrl} value={intake} canEdit={editOwn} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="font-semibold">Defaults for every website</h2>
            <p className="mt-1 mb-4 text-sm text-muted">Each client&apos;s website can override these on its own settings page.</p>
            <h3 className="text-sm font-medium">Client approval before building</h3>
            <p className="mt-1 mb-3 text-xs text-muted">
              On: the client approves the preview before WordPress is built. Off: an Admin approves in internal review and the build starts. Clients who keep their
              current design get no design review either way.
            </p>
            <AgencyApprovalToggle value={s.requireClientApproval} canEdit={editOwn} />
            <h3 className="mt-6 text-sm font-medium">Design speed</h3>
            <p className="mt-1 mb-3 text-xs text-muted">How much AI review a new design gets before it&apos;s shown. Times are learned from this partner&apos;s websites.</p>
            <AgencyDesignSpeed value={s.designSpeed} times={times} canEdit={editOwn} />
          </Card>

          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Team</h2>
                <p className="mt-0.5 text-sm text-muted">Admins manage clients and settings; Designers work on websites.</p>
              </div>
            </div>
            <ul className="divide-y divide-border">
              {team.map((m) => (
                <li key={m.membershipId} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <UserRound size={16} className="mt-0.5 shrink-0 text-muted" />
                    <div className="min-w-0 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{m.name}</span>
                        {m.userId === u.id && <Badge>You</Badge>}
                        {!(editOwn && m.userId !== u.id && m.role !== "super_admin") && <Badge tone="primary">{ROLE_LABELS[m.role]}</Badge>}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {m.email} · joined {timeAgo(m.since)}
                      </div>
                    </div>
                  </div>
                  {editOwn && m.userId !== u.id && m.role !== "super_admin" && (
                    <LoginActions membershipId={m.membershipId} email={m.email} role={m.role as "admin" | "designer"} team />
                  )}
                </li>
              ))}
            </ul>
            {editOwn && (
              <div className="mt-3">
                <AddLoginForm kind="team" />
              </div>
            )}
            {!editOwn && <p className="mt-3 text-xs text-muted">{own ? "Only Admins can manage the team." : "Read-only."}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
