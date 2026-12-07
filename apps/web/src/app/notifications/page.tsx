import Link from "next/link";
import { revalidatePath } from "next/cache";
import { db, notifications, and, count, desc, eq, isNull } from "@acfb/db";
import { Pager } from "@/components/pager";
import { parsePage, withParams } from "@/lib/paging";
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

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const u = await requireUser();
  const { page, size, offset } = parsePage(await searchParams, 30);
  const [rows, [{ n: total } = { n: 0 }], [{ n: unread } = { n: 0 }]] = await Promise.all([
    db.query.notifications.findMany({ where: eq(notifications.userId, u.id), orderBy: desc(notifications.createdAt), limit: size, offset }),
    db.select({ n: count() }).from(notifications).where(eq(notifications.userId, u.id)),
    db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, u.id), isNull(notifications.readAt))),
  ]);
  const nav =
    u.role === "client"
      ? [{ href: "/portal", label: "My websites" }]
      : [
          { href: "/admin", label: "Dashboard" },
          { href: "/admin/pipeline", label: "Pipeline" },
          { href: "/admin/clients", label: "Clients" },
          { href: "/admin/activity", label: "Activity" },
        ];

  return (
    <AppShell user={u} nav={nav}>
      <PageHeader
        title="Notifications"
        actions={
          unread > 0 && (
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
      <Pager page={page} size={size} total={total} href={(n) => withParams("/notifications", {}, { page: n })} />
    </AppShell>
  );
}
