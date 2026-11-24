import { AppShell } from "@/components/app-shell";
import { requireClient } from "@/lib/session";

export default async function PortalLayout({ children }: LayoutProps<"/portal">) {
  const user = await requireClient();
  return (
    <AppShell user={user} nav={[{ href: "/portal", label: "My websites" }]}>
      {children}
    </AppShell>
  );
}
