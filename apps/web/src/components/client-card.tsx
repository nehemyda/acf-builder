import Link from "next/link";
import { Mail, Phone, Settings, UserRound } from "lucide-react";
import { db, memberships, user, and, eq } from "@acfb/db";
import { CopyId } from "@/components/copy-id";
import { Card } from "@/components/ui";
import { CustomerIdEditor } from "@/app/admin/partners/client-tools";
import { timeAgo } from "@/lib/utils";

/** The client behind a website: IDs, contact and who can sign in to the portal. */
export async function ClientCard({
  client,
  orderId,
  canEdit,
  settingsHref,
}: {
  client: { id: string; organizationId: string; agId: string; customerId: string | null; contactName: string | null; contactEmail: string | null; contactPhone: string | null; createdAt: Date };
  orderId: string;
  canEdit: boolean;
  /** The client's settings page (details, portal logins, this website's overrides). */
  settingsHref: string;
}) {
  const logins = await db
    .select({ id: user.id, name: user.name, email: user.email, since: memberships.createdAt })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.organizationId, client.organizationId), eq(memberships.clientId, client.id)));
  return (
    <Card className="space-y-3 p-5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Client</h3>
        <Link href={settingsHref} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
          <Settings size={13} /> Settings
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <CopyId id={client.agId} label="AG-ID" />
        <CopyId id={orderId} label="Order" />
      </div>
      <CustomerIdEditor clientId={client.id} customerId={client.customerId} canEdit={canEdit} />
      <div className="space-y-1 border-t border-border pt-3">
        <div>{client.contactName ?? "—"}</div>
        {client.contactEmail && (
          <a href={`mailto:${client.contactEmail}`} className="flex items-center gap-1.5 text-muted hover:text-primary">
            <Mail size={13} /> {client.contactEmail}
          </a>
        )}
        {client.contactPhone && (
          <a href={`tel:${client.contactPhone}`} className="flex items-center gap-1.5 text-muted hover:text-primary">
            <Phone size={13} /> {client.contactPhone}
          </a>
        )}
        <div className="text-xs text-muted">Client since {timeAgo(client.createdAt)}</div>
      </div>
      <div className="space-y-1.5 border-t border-border pt-3">
        <div className="text-xs font-medium text-muted">Portal logins</div>
        {logins.length === 0 ? (
          <p className="text-xs text-muted">No one can sign in for this client yet.</p>
        ) : (
          logins.map((l) => (
            <div key={l.id} className="flex items-start gap-2">
              <UserRound size={14} className="mt-0.5 shrink-0 text-muted" />
              <div className="min-w-0">
                <div className="truncate">{l.name}</div>
                <div className="truncate text-xs text-muted">{l.email}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
