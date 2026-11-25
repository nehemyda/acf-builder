import { agencySettings } from "@acfb/db/settings";
import { isAdmin } from "@acfb/shared";
import { AgencyApprovalToggle } from "@/components/approval-toggle";
import { Card, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const u = await requireStaff();
  const s = await agencySettings(u.organizationId);

  return (
    <>
      <PageHeader title="Settings" subtitle={`${u.organizationName} — defaults for every project. Each project can override them on its page.`} />
      <Card className="max-w-2xl p-6">
        <h2 className="font-semibold">Client approval before building</h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          <strong className="font-medium text-foreground">On:</strong> after your internal review the preview goes to the client (portal or public review link), and
          WordPress is built only after they approve. <strong className="font-medium text-foreground">Off:</strong> an Admin approves in internal review and the build
          starts right away. The AI never builds a site without a person approving it.
        </p>
        <AgencyApprovalToggle value={s.requireClientApproval} canEdit={isAdmin(u.role)} />
        {!isAdmin(u.role) && <p className="mt-2 text-xs text-muted">Only Admins can change agency settings.</p>}
      </Card>
    </>
  );
}
