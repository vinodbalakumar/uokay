export type AdminRole = "ADMIN" | "MODERATOR" | "SUPPORT";
export type AdminSectionId = "overview" | "users" | "creators" | "reports" | "calls" | "rooms" | "finance" | "spin" | "audit" | "contact" | "deletions" | "qa-codes" | "settings" | "release-notes" | "advertiser-analytics" | "revenue-readiness";

export function canViewAdminSection(role: string | undefined, section: AdminSectionId, canIssueQaOtpCodes = false): boolean {
  if (section === "release-notes" || section === "advertiser-analytics" || section === "revenue-readiness") return role === "ADMIN";
  if (section === "settings") return role === "ADMIN" || role === "MODERATOR" || role === "SUPPORT";
  if (section === "qa-codes") return role === "ADMIN" && canIssueQaOtpCodes;
  if (role === "ADMIN") return true;
  if (role === "MODERATOR") return section !== "finance" && section !== "spin" && section !== "contact" && section !== "deletions";
  if (role === "SUPPORT") return section === "overview" || section === "users" || section === "contact" || section === "deletions";
  return false;
}
