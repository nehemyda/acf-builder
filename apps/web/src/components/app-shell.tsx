import Link from "next/link";
import { Bell } from "lucide-react";
import { db, notifications, and, count, eq, isNull } from "@acfb/db";
import { ROLE_LABELS } from "@acfb/shared";
import type { CurrentUser } from "@/lib/session";
import { SignOutButton } from "./sign-out-button";

export async function AppShell({
  user,
  nav,
  children,
}: {
  user: CurrentUser;
  nav: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  const [unread] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  const n = unread?.n ?? 0;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-primary text-xs font-bold text-white">AB</span>
            <span className="hidden lg:inline">ACF Builder</span>
          </Link>
          {/* Many sections: the nav scrolls sideways on narrow screens instead of wrapping the header. */}
          <nav className="flex min-w-0 items-center gap-0.5 overflow-x-auto text-sm [scrollbar-width:none]">
            {nav.map((item) => (
              <Link key={item.href} href={item.href} className="shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-muted hover:bg-background hover:text-foreground">
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-3 text-sm">
            <Link href="/notifications" className="relative rounded-md p-2 text-muted hover:bg-background hover:text-foreground" aria-label="Notifications">
              <Bell size={18} />
              {n > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">
                  {n}
                </span>
              )}
            </Link>
            <div className="hidden whitespace-nowrap text-right leading-tight xl:block">
              <div className="font-medium">{user.name}</div>
              <div className="text-xs text-muted">
                {ROLE_LABELS[user.role]} · {user.organizationName}
              </div>
            </div>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}
