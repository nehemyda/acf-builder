import { redirect } from "next/navigation";
import { partnerPath } from "@/lib/ids";
import { requireStaff } from "@/lib/session";

/** Old address: a partner's clients now live at /admin/partners/{PID}. */
export default async function OldClients() {
  const u = await requireStaff();
  redirect(partnerPath(u.organizationPid));
}
