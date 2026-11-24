import Link from "next/link";
import { revalidatePath } from "next/cache";
import { db, notifications, and, desc, eq, isNull } from "@acfb/db";
import { AppShell } from "@/components/app-shell";
import { Button, Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Notifications" };

async function markAllRead() {
  "use server";
  const u = await requireUser();
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, u.id), isNull(notifications.readAt)));
  revalidatePath("/notifications");
}

export default async function NotificationsPage() {
  const u = await requireUser();
  const rows = await db.query.notifications.findMany({
    where: eq(notifications.userId, u.id),
    orderBy: desc(notifications.createdAt),
    limit: 100,
  });
  const nav =
    u.role === "client"
      ? [{ href: "/portal", label: "My websites" }]
      : [
          { href: "/admin", label: "Pipeline" },
          { href: "/admin/clients", label: "Clients" },
          { href: "/admin/activity", label: "Activity" },
        ];

  return (
    <AppShell user={u} nav={nav}>
      <PageHeader
        title="Notifications"
        actions={
          rows.some((r) => !r.readAt) && (
            <form action={markAllRead}>
              <Button variant="secondary" size="sm">
                Mark all read
              </Button>
            </form>
          )
        }
      />
      <Card className="divide-y divide-border">
        {rows.map((n) => (
          <Link key={n.id} href={n.link ?? "#"} className="flex gap-3 p-4 hover:bg-background">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-primary"}`} />
            <div className="min-w-0">
              <div className="text-sm font-medium">{n.title}</div>
              {n.body && <div className="whitespace-pre-wrap text-sm text-muted">{n.body}</div>}
              <div className="mt-1 text-xs text-muted">{timeAgo(n.createdAt)}</div>
            </div>
          </Link>
        ))}
        {rows.length === 0 && <div className="p-8 text-center text-sm text-muted">You're all caught up.</div>}
      </Card>
    </AppShell>
  );
}
