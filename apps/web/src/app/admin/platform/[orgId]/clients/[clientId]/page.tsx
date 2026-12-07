import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { db, organizations, eq } from "@acfb/db";
import { ClientDetailView, loadClientDetail } from "@/components/client-detail";
import { PageHeader } from "@/components/ui";
import { platformScope } from "@/lib/platform";

export const metadata = { title: "Client" };
export const dynamic = "force-dynamic";

export default async function PlatformClientPage({ params }: PageProps<"/admin/platform/[orgId]/clients/[clientId]">) {
  const { orgId, clientId } = await params;
  const { read } = await platformScope(orgId);
  const data = await read(async () => {
    const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
    const d = org ? await loadClientDetail(orgId, clientId) : null;
    return d && org ? { org, d } : null;
  });
  if (!data) notFound();
  const { org, d } = data;
  return (
    <>
      <Link href={`/admin/platform/${orgId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={14} /> {org.name}
      </Link>
      <PageHeader title={d.client.businessName} subtitle={`Client of ${org.name} · read-only view`} />
      <ClientDetailView d={d} />
    </>
  );
}
