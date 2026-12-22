import type { AdminRole } from "@prisma/client";

export const QA_OTP_ADMIN_TARGETS = [
  { suffix: "1680", phoneE164: "+16786971680" },
  { suffix: "1681", phoneE164: "+16786971681" },
  { suffix: "1682", phoneE164: "+16786971682" },
  { suffix: "1683", phoneE164: "+16786971683" },
  { suffix: "1684", phoneE164: "+16786971684" },
  { suffix: "1685", phoneE164: "+16786971685" },
  { suffix: "1686", phoneE164: "+16786971686" },
  { suffix: "1687", phoneE164: "+16786971687" },
  { suffix: "1688", phoneE164: "+16786971688" },
  { suffix: "1689", phoneE164: "+16786971689" },
] as const;
export type QaOtpAdminTargetSuffix = (typeof QA_OTP_ADMIN_TARGETS)[number]["suffix"];
export const QA_OTP_ADMIN_TARGET_SUFFIXES: readonly QaOtpAdminTargetSuffix[] = QA_OTP_ADMIN_TARGETS.map((target) => target.suffix);

export function getQaOtpAdminTarget(suffix: string) {
  return QA_OTP_ADMIN_TARGETS.find((target) => target.suffix === suffix);
}

export function canIssueQaOtpCodes(
  adminId: string,
  role: AdminRole | string,
  ownerAdminId: string | null,
  nodeEnv: string,
): boolean {
  return nodeEnv === "development" && role === "ADMIN" && ownerAdminId !== null && adminId === ownerAdminId;
}

export function isQaOtpAdminTargetSuffix(value: string): value is QaOtpAdminTargetSuffix {
  return QA_OTP_ADMIN_TARGETS.some((target) => target.suffix === value);
}
