import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui";
import { intakeOrg } from "@/lib/intake";

export const metadata = { title: "Thank you" };

export default async function DonePage({ params }: PageProps<"/start/[org]/done">) {
  const { org: slug } = await params;
  const org = await intakeOrg(slug);
  if (!org) notFound();
  return (
    <div className="grid flex-1 place-items-center px-4 py-16">
      <Card className="max-w-md p-8 text-center">
        <CheckCircle2 className="mx-auto mb-4 text-success" size={40} />
        <h1 className="text-2xl font-semibold tracking-tight">Thank you — we have your answers</h1>
        <p className="mt-3 text-muted">
          {org.name} will start on your website. We emailed you a link to set your password, so you can follow progress, review the design and approve it.
        </p>
        <Link href="/login?next=/portal" className="mt-6 inline-block text-sm font-medium text-primary underline">
          Already set your password? Log in
        </Link>
      </Card>
    </div>
  );
}
