"use server";

import { cookies } from "next/headers";
import { VIEW_COOKIE } from "@/lib/pipeline-view";

/** Remembers the pipeline view (board / list) for next time. */
export async function setPipelineView(view: "board" | "list") {
  (await cookies()).set(VIEW_COOKIE, view === "list" ? "list" : "board", { path: "/admin", maxAge: 31_536_000, sameSite: "lax" });
}
