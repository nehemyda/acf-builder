export const ROLES = ["super_admin", "admin", "designer", "client"] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: readonly Role[] = ["super_admin", "admin", "designer"];
export const ADMIN_ROLES: readonly Role[] = ["super_admin", "admin"];

export const isStaff = (role: Role) => STAFF_ROLES.includes(role);
export const isAdmin = (role: Role) => ADMIN_ROLES.includes(role);

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  designer: "Designer",
  client: "Client",
};
