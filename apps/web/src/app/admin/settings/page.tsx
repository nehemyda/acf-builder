import { redirect } from "next/navigation";
import { partnerPath } from "@/lib/ids";
import { requireStaff } from "@/lib/session";

/** Settings moved to the partner: /admin/partners/{PID}/settings. */
export default async function SettingsPage() {
  const u = await requireStaff();
  redirect(`${partnerPath(u.organizationPid)}/settings`);
}
