import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ClientDetailView, loadClientDetail } from "@/components/client-detail";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/admin/clients/[id]">) {
  const u = await requireStaff();
  const d = await loadClientDetail(u.organizationId, (await params).id);
  return { title: d?.client.businessName ?? "Client" };
}

export default async function ClientPage({ params }: PageProps<"/admin/clients/[id]">) {
  const u = await requireStaff();
  const d = await loadClientDetail(u.organizationId, (await params).id);
  if (!d) notFound();
  return (
    <>
      <Link href="/admin/clients" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={14} /> Clients
      </Link>
      <PageHeader title={d.client.businessName} subtitle={d.client.contactName ? `Contact: ${d.client.contactName}` : undefined} />
      <ClientDetailView d={d} projectHref={(id) => `/admin/projects/${id}`} />
    </>
  );
}
