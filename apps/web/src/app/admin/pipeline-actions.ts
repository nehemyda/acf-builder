"use server";

import { cookies } from "next/headers";
import { VIEW_COOKIES } from "@/lib/pipeline-view";

/** Remembers a page's view choice (pipeline board/list, clients cards/list) for next time. */
export async function setViewChoice(cookie: string, view: string) {
  const c = VIEW_COOKIES[cookie];
  if (!c || !c.views.includes(view)) return;
  (await cookies()).set(cookie, view, { path: c.path, maxAge: 31_536_000, sameSite: "lax" });
}
