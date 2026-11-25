import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/session";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireStaff();
  return (
    <AppShell
      user={user}
      nav={[
        { href: "/admin", label: "Pipeline" },
        { href: "/admin/clients", label: "Clients" },
        { href: "/admin/activity", label: "Activity" },
        { href: "/admin/usage", label: "Usage" },
        { href: "/admin/health", label: "Health" },
        { href: "/admin/settings", label: "Settings" },
      ]}
    >
      {children}
    </AppShell>
  );
}
