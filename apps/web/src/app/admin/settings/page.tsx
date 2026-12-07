import { agencySettings } from "@acfb/db/settings";
import { isAdmin } from "@acfb/shared";
import { AgencyApprovalToggle } from "@/components/approval-toggle";
import { IntakeSettings } from "@/components/intake-settings";
import { AgencyDesignSpeed } from "@/components/design-speed";
import { stageTimes } from "@/lib/eta";
import { db, eq, organizations } from "@acfb/db";
import { readIntakeSettings } from "@/lib/intake";
import { Card, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const u = await requireStaff();
  const s = await agencySettings(u.organizationId);
  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, u.organizationId) });
  const intake = readIntakeSettings(org?.settings);
  const times = await stageTimes(u.organizationId);
  // The short link (/start) opens this agency's form unless another agency is set as the default.
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const isDefault = !process.env.PUBLIC_FORM_AGENCY || process.env.PUBLIC_FORM_AGENCY === org?.slug;
  const formUrl = isDefault ? `${base}/start` : `${base}/start/${org?.slug ?? ""}`;

  return (
    <>
      <PageHeader title="Settings" subtitle={`${u.organizationName} — defaults for every project. Each project can override them on its page.`} />
      <Card className="max-w-2xl p-6">
        <h2 className="font-semibold">Client approval before building</h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          <strong className="font-medium text-foreground">On:</strong> after your internal review the preview goes to the client (portal or public review link), and
          WordPress is built only after they approve. <strong className="font-medium text-foreground">Off:</strong> an Admin approves in internal review and the build
          starts right away. Exception: a client who chose “Keep my current website design” in the CC form gets no design review; WordPress is built straight after the rebuild.
        </p>
        <AgencyApprovalToggle value={s.requireClientApproval} canEdit={isAdmin(u.role)} />
        {!isAdmin(u.role) && <p className="mt-2 text-xs text-muted">Only Admins can change agency settings.</p>}
      </Card>
      <Card className="mt-6 max-w-2xl p-6">
        <h2 className="font-semibold">Design speed</h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          How much AI review a new design gets before it&apos;s shown. <strong className="font-medium text-foreground">Fast</strong> skips the visual
          review; <strong className="font-medium text-foreground">Standard</strong> does one round; <strong className="font-medium text-foreground">Best</strong> does
          up to two. Times are learned from your own projects.
        </p>
        <AgencyDesignSpeed value={s.designSpeed} times={times} canEdit={isAdmin(u.role)} />
      </Card>
      <Card className="mt-6 max-w-2xl p-6">
        <h2 className="font-semibold">Public CC form</h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          Put this link on your website. New clients fill in the form without an account; their login is created when they submit, and they get an
          email to set a password.
        </p>
        <IntakeSettings url={formUrl} value={intake} canEdit={isAdmin(u.role)} />
      </Card>
    </>
  );
}
