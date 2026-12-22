import type { AdminRole } from "@prisma/client";

export const QA_OTP_ADMIN_TARGET_SUFFIXES = ["1680", "1681", "1682"] as const;
export type QaOtpAdminTargetSuffix = (typeof QA_OTP_ADMIN_TARGET_SUFFIXES)[number];

export function canIssueQaOtpCodes(
  adminId: string,
  role: AdminRole | string,
  ownerAdminId: string | null,
  nodeEnv: string,
): boolean {
  return nodeEnv === "development" && role === "ADMIN" && ownerAdminId !== null && adminId === ownerAdminId;
}

export function isQaOtpAdminTargetSuffix(value: string): value is QaOtpAdminTargetSuffix {
  return (QA_OTP_ADMIN_TARGET_SUFFIXES as readonly string[]).includes(value);
}
