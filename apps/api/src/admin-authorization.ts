export type AdminRoleName = "ADMIN" | "MODERATOR" | "SUPPORT";
export type AdminReadResource = "overview" | "users" | "creators" | "reports" | "calls" | "rooms" | "finance" | "audit" | "support";

export function canReadAdminResource(role: AdminRoleName, resource: AdminReadResource): boolean {
  if (role === "ADMIN") return true;
  if (role === "MODERATOR") return resource !== "finance" && resource !== "support";
  return resource === "overview" || resource === "users" || resource === "support";
}

export function canManagePublicSupport(role: AdminRoleName): boolean {
  return role === "ADMIN" || role === "SUPPORT";
}

export function canReviewCreator(role: AdminRoleName): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

export function canReviewSafetyReports(role: AdminRoleName): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

export function canManageUserAccess(role: AdminRoleName): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

export function canReadUserDetails(role: AdminRoleName): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

export function canManageSpinRewards(role: AdminRoleName): boolean {
  return role === "ADMIN";
}

export function canReadSpinClaims(role: AdminRoleName): boolean {
  return canReadAdminResource(role, "finance");
}

export function canManageReleaseNotes(role: AdminRoleName): boolean {
  return role === "ADMIN";
}

export function canManageCelebrityDesignation(role: AdminRoleName): boolean {
  return role === "ADMIN";
}