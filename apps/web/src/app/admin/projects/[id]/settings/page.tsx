import { UserRound } from "lucide-react";
import { db, memberships, user, and, asc, eq } from "@acfb/db";
import { agencySettings, isDesignSpeed } from "@acfb/db/settings";
import { isAdmin } from "@acfb/shared";
import { AddLoginForm, ClientDetailsForm, LoginActions } from "@/app/admin/partners/settings-forms";
import { ProjectApprovalToggle } from "@/components/approval-toggle";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CopyId } from "@/components/copy-id";
import { ProjectDesignSpeed } from "@/components/design-speed";
import { Card, PageHeader } from "@/components/ui";
import { stageTimes } from "@/lib/eta";
import { requireStaff } from "@/lib/session";
import { timeAgo } from "@/lib/utils";
import { loadWebsite } from "@/lib/website";

export const metadata = { title: "Client settings" };

/**
 * Settings of one client (served at /admin/partners/{PID}/{AG-ID}/settings): business and contact
 * details, this website's approval and design speed, and who can sign in to the client portal.
 */
export default async function ClientSettingsPage({ params, searchParams }: PageProps<"/admin/projects/[id]/settings">) {
  const u = await requireStaff();
  const { id } = await params;
  const { p, client, trail } = await loadWebsite(u, id, await searchParams, "settings");
  const canEdit = isAdmin(u.role);
  const [agency, times, logins] = await Promise.all([
    agencySettings(p.organizationId),
    stageTimes(p.organizationId),
    db
      .select({ membershipId: memberships.id, name: user.name, email: user.email, since: memberships.createdAt })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(memberships.organizationId, p.organizationId), eq(memberships.clientId, client.id)))
      .orderBy(asc(memberships.createdAt)),
  ]);

  return (
    <>
      <Breadcrumbs items={trail("Settings")} />
      <PageHeader
        title="Client settings"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{client.businessName}</span>
            <CopyId id={client.agId} label="AG-ID" />
            <CopyId id={p.orderId} label="Order" />
          </span>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="mb-4 font-semibold">Business &amp; contact</h2>
            <ClientDetailsForm client={client} canEdit={canEdit} />
            {!canEdit && <p className="mt-3 text-xs text-muted">Only Admins can change client details.</p>}
          </Card>

          <Card className="p-6">
            <h2 className="font-semibold">Portal logins</h2>
            <p className="mt-0.5 mb-3 text-sm text-muted">People who can sign in to the client portal for this website: fill in the CC form, review and approve.</p>
            {logins.length === 0 ? (
              <p className="py-2 text-sm text-muted">No one can sign in for this client yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {logins.map((l) => (
                  <li key={l.membershipId} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-start gap-2 text-sm">
                      <UserRound size={16} className="mt-0.5 shrink-0 text-muted" />
                      <div className="min-w-0">
                        <div className="font-medium">{l.name}</div>
                        <div className="truncate text-xs text-muted">
                          {l.email} · added {timeAgo(l.since)}
                        </div>
                      </div>
                    </div>
                    {canEdit && <LoginActions membershipId={l.membershipId} email={l.email} team={false} />}
                  </li>
                ))}
              </ul>
            )}
            {canEdit && (
              <div className="mt-3">
                <AddLoginForm kind="client" clientId={client.id} />
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <h2 className="font-semibold">This website</h2>
          <p className="-mt-2 text-sm text-muted">Overrides the partner defaults for this client only.</p>
          <ProjectApprovalToggle projectId={p.id} value={p.requireClientApproval} agencyDefault={agency.requireClientApproval} canEdit={canEdit} />
          <ProjectDesignSpeed
            projectId={p.id}
            value={isDesignSpeed(p.designSpeed) ? p.designSpeed : null}
            agencyDefault={agency.designSpeed}
            times={times}
            canEdit={canEdit}
            locked={p.status === "design_generating"}
          />
        </div>
      </div>
    </>
  );
}
