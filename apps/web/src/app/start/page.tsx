import { notFound, redirect } from "next/navigation";
import { db, sql, withDbContext } from "@acfb/db";

export const dynamic = "force-dynamic";

/**
 * Short public form link: /start opens the agency's form (/start/<agency>). The agency is
 * PUBLIC_FORM_AGENCY when set (several agencies on one install), else the agency whose form is open.
 */
export default async function StartShortcut() {
  const slug =
    process.env.PUBLIC_FORM_AGENCY ||
    (await withDbContext({}, () => db.execute<{ slug: string | null }>(sql`select acfb_intake_default() as slug`))).rows[0]?.slug;
  if (!slug) notFound();
  redirect(`/start/${slug}`);
}
