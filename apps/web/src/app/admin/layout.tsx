import { AppShell } from "@/components/app-shell";
import { isAdmin } from "@acfb/shared";
import { partnerPath } from "@/lib/ids";
import { requireStaff } from "@/lib/session";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireStaff();
  return (
    <AppShell
      user={user}
      nav={[
        { href: "/admin", label: "Dashboard" },
        { href: "/admin/pipeline", label: "Pipeline" },
        // Super admin: every partner. Partner staff: their own clients (businesses).
        ...(user.role === "super_admin" ? [{ href: "/admin/partners", label: "Partners" }] : []),
        { href: partnerPath(user.organizationPid), label: "Clients" },
        { href: "/admin/activity", label: "Activity" },
        { href: "/admin/usage", label: "Usage" },
        { href: "/admin/health", label: "Health" },
        // Ops agent (docs/09): Admins only.
        ...(isAdmin(user.role) ? [{ href: "/admin/ops", label: "Ops" }] : []),
        { href: `${partnerPath(user.organizationPid)}/settings`, label: "Settings" },
      ]}
    >
      {children}
    </AppShell>
  );
}
