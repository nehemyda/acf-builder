/** Remembered list/board choices per admin page (cookie name → allowed views). */
export const VIEW_COOKIE = "acfb_pipeline_view";
export const CLIENTS_VIEW_COOKIE = "acfb_clients_view";
export const VIEW_COOKIES: Record<string, { path: string; views: string[] }> = {
  [VIEW_COOKIE]: { path: "/admin/pipeline", views: ["board", "list"] },
  [CLIENTS_VIEW_COOKIE]: { path: "/admin/partners", views: ["cards", "list"] },
};
