import { QA_OTP_ADMIN_TARGETS } from "./qa-otp-admin-authorization.js";

export type QaDemoAccount = { phoneE164?: string; qaTestAccount?: boolean; status?: string; acceptedTermsAt?: Date | null; acceptedPrivacyAt?: Date | null };
export function eligibleQaDemoAccount(user: QaDemoAccount | null): boolean {
  return Boolean(user?.qaTestAccount && user.status === "ACTIVE" && user.acceptedTermsAt && user.acceptedPrivacyAt
    && QA_OTP_ADMIN_TARGETS.some(target => target.phoneE164 === user.phoneE164));
}
export function qaDemoEnabled(flag: string): boolean {
  return process.env.NODE_ENV === "development" && process.env[flag] === "true";
}
