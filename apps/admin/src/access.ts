export type AdminRole = "ADMIN" | "MODERATOR" | "SUPPORT";
export type AdminSectionId = "overview" | "users" | "creators" | "reports" | "calls" | "rooms" | "finance" | "spin" | "audit" | "contact" | "deletions";

export function canViewAdminSection(role: string | undefined, section: AdminSectionId): boolean {
  if (role === "ADMIN") return true;
  if (role === "MODERATOR") return section !== "finance" && section !== "spin" && section !== "contact" && section !== "deletions";
  if (role === "SUPPORT") return section === "overview" || section === "users" || section === "contact" || section === "deletions";
  return false;
}
