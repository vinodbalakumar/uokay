/** Provider-independent production OTP preparation. This module is deliberately
 * not wired to AuthService or the production startup guard. No provider/send,
 * credential, account creation, challenge persistence, or session is supplied.
 */
export const PRODUCTION_OTP_MAX_AGE_MS = 5 * 60_000;
export const PRODUCTION_OTP_MAX_ATTEMPTS = 5;
export const PRODUCTION_OTP_PROVIDER_TIMEOUT_MS = 10_000;

// A reviewed managed-verification adapter must keep provider secrets private,
// authenticate its upstream result, honor abort/deadlines, and normalize it to
// these bound receipts. Returning the caller's input alone is not verification.
export interface ProductionOtpVerificationProvider {
  readonly realm: "PRODUCTION";
  readonly mode: "MANAGED_VERIFICATION";
  begin(input: {
    phoneE164: string; challengeId: string; destinationBinding: string;
    idempotencyKey: string; expiresAtMs: number; signal: AbortSignal;
  }): Promise<unknown>;
  check(input: {
    phoneE164: string; challengeId: string; destinationBinding: string;
    providerAttemptId: string; code: string; signal: AbortSignal;
  }): Promise<unknown>;
}

/** Durable, server-owned challenge context. destinationBinding is a keyed,
 * non-reversible phone binding, not the phone or a plain hash of it.
 */
export type ProductionOtpBinding = {
  realm: "PRODUCTION"; challengeId: string; destinationBinding: string;
  installationId: string; issuedAtMs: number; expiresAtMs: number;
};
export type AcceptedProductionOtp = ProductionOtpBinding & {
  status: "PROVIDER_ACCEPTED"; providerAttemptId: string;
};
export type ProductionOtpStartDecision =
  | { status: "PROVIDER_ACCEPTED"; challenge: AcceptedProductionOtp }
  | { status: "UNAVAILABLE" };

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const opaqueId = /^[A-Za-z0-9._-]{1,200}$/;
const keyedBinding = /^[a-f\d]{64}$/i;
const finiteTime = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function isLiveBinding(binding: ProductionOtpBinding, nowMs: number): boolean {
  return binding.realm === "PRODUCTION" && uuid.test(binding.challengeId) && uuid.test(binding.installationId) &&
    keyedBinding.test(binding.destinationBinding) && finiteTime(binding.issuedAtMs) && finiteTime(binding.expiresAtMs) && finiteTime(nowMs) &&
    binding.issuedAtMs <= nowMs && nowMs < binding.expiresAtMs &&
    binding.expiresAtMs - binding.issuedAtMs <= PRODUCTION_OTP_MAX_AGE_MS;
}

/** A timeout, rejection, unknown provider result, wrong realm, mismatched
 * binding, or invalid expiry never creates a verification-capable challenge.
 * Provider acceptance is not evidence that an SMS reached a device.
 */
export function evaluateProductionOtpStart(binding: ProductionOtpBinding, response: unknown, nowMs: number, aborted = false): ProductionOtpStartDecision {
  const value = record(response);
  if (aborted || !isLiveBinding(binding, nowMs) || !value || value.realm !== "PRODUCTION" || value.status !== "ACCEPTED" ||
      value.challengeId !== binding.challengeId || value.destinationBinding !== binding.destinationBinding ||
      typeof value.providerAttemptId !== "string" || !opaqueId.test(value.providerAttemptId) ||
      !finiteTime(value.expiresAtMs) || value.expiresAtMs <= nowMs || value.expiresAtMs > binding.expiresAtMs) return { status: "UNAVAILABLE" };
  return { status: "PROVIDER_ACCEPTED", challenge: {
    ...binding, expiresAtMs: value.expiresAtMs, status: "PROVIDER_ACCEPTED", providerAttemptId: value.providerAttemptId,
  } };
}

export type ProductionOtpVerifyDecision = { status: "INVALID" } | { status: "ELIGIBLE_TO_CONSUME"; challengeId: string };
/** The attempt number must be durably reserved before contacting a provider;
 * a positive decision is not a login. The future transactional caller must
 * recheck expiry/attempt/version, atomically consume once and enforce current
 * account/age/legal/session policies before issuing any token.
 */
export function evaluateProductionOtpVerification(input: {
  challenge: AcceptedProductionOtp; installationId: string; code: string;
  reservedAttempt: number; consumedAtMs: number | null; nowMs: number; aborted?: boolean;
  response: unknown;
}): ProductionOtpVerifyDecision {
  const {challenge,response,nowMs}=input;
  const value=record(response);
  if(input.aborted || challenge.status!=="PROVIDER_ACCEPTED" || !isLiveBinding(challenge,nowMs) ||
      input.installationId!==challenge.installationId || !/^\d{6}$/.test(input.code) ||
      !opaqueId.test(challenge.providerAttemptId) || input.consumedAtMs!==null ||
      !Number.isInteger(input.reservedAttempt) || input.reservedAttempt<1 || input.reservedAttempt>PRODUCTION_OTP_MAX_ATTEMPTS ||
      !value || value.realm!=="PRODUCTION" || value.status!=="VERIFIED" ||
      value.challengeId!==challenge.challengeId || value.destinationBinding!==challenge.destinationBinding ||
      value.providerAttemptId!==challenge.providerAttemptId) return {status:"INVALID"};
  return {status:"ELIGIBLE_TO_CONSUME",challengeId:challenge.challengeId};
}

/** Explicit reviewed evidence, not an environment flag or a credential store.
 * These checkpoints are informational; none can activate the current API.
 */
export type ProductionOtpReadinessEvidence = {
  provider: Pick<ProductionOtpVerificationProvider,"realm"|"mode"> | null;
  providerApproved: boolean;
  providerDeliveryVerified: boolean;
  protectedSecretsVerified: boolean;
  approvedDestinationAndSpendLimits: boolean;
  durableChallengeStoreVerified: boolean;
  distributedRateAndAttemptLimitsVerified: boolean;
  realmIsolationVerified: boolean;
  finiteSessionLifecycleVerified: boolean;
  accountAndAdultEligibilityVerified: boolean;
  finalLegalApproved: boolean;
  termsVersion: string | null;
  privacyVersion: string | null;
  restrictedReviewerAccessVerified: boolean;
};
export type ProductionOtpReadinessBlocker =
  | "PROVIDER_UNAVAILABLE" | "PROVIDER_APPROVAL_REQUIRED" | "PROVIDER_DELIVERY_UNVERIFIED"
  | "PROTECTED_SECRETS_UNVERIFIED" | "DESTINATION_SPEND_CONTROLS_UNVERIFIED"
  | "DURABLE_CHALLENGES_UNVERIFIED" | "DISTRIBUTED_RATE_LIMITS_UNVERIFIED"
  | "AUTH_REALM_ISOLATION_UNVERIFIED" | "FINITE_SESSION_LIFECYCLE_UNVERIFIED"
  | "ACCOUNT_ADULT_ELIGIBILITY_UNVERIFIED" | "FINAL_LEGAL_UNAPPROVED"
  | "REVIEW_ACCESS_UNVERIFIED" | "PRODUCTION_BOOT_GUARDED";
function finalVersion(value:string|null):boolean {
  return typeof value==="string" && value.trim().length>0 && !/draft|local|test|\bqa\b/i.test(value);
}
export function productionOtpReadiness(evidence:ProductionOtpReadinessEvidence):{
  activationAllowed:false; blockers:ProductionOtpReadinessBlocker[];
} {
  const blockers:ProductionOtpReadinessBlocker[]=[];
  if(evidence.provider?.realm!=="PRODUCTION"||evidence.provider?.mode!=="MANAGED_VERIFICATION")blockers.push("PROVIDER_UNAVAILABLE");
  if(evidence.providerApproved!==true)blockers.push("PROVIDER_APPROVAL_REQUIRED");
  if(evidence.providerDeliveryVerified!==true)blockers.push("PROVIDER_DELIVERY_UNVERIFIED");
  if(evidence.protectedSecretsVerified!==true)blockers.push("PROTECTED_SECRETS_UNVERIFIED");
  if(evidence.approvedDestinationAndSpendLimits!==true)blockers.push("DESTINATION_SPEND_CONTROLS_UNVERIFIED");
  if(evidence.durableChallengeStoreVerified!==true)blockers.push("DURABLE_CHALLENGES_UNVERIFIED");
  if(evidence.distributedRateAndAttemptLimitsVerified!==true)blockers.push("DISTRIBUTED_RATE_LIMITS_UNVERIFIED");
  if(evidence.realmIsolationVerified!==true)blockers.push("AUTH_REALM_ISOLATION_UNVERIFIED");
  if(evidence.finiteSessionLifecycleVerified!==true)blockers.push("FINITE_SESSION_LIFECYCLE_UNVERIFIED");
  if(evidence.accountAndAdultEligibilityVerified!==true)blockers.push("ACCOUNT_ADULT_ELIGIBILITY_UNVERIFIED");
  if(evidence.finalLegalApproved!==true||!finalVersion(evidence.termsVersion)||!finalVersion(evidence.privacyVersion))blockers.push("FINAL_LEGAL_UNAPPROVED");
  if(evidence.restrictedReviewerAccessVerified!==true)blockers.push("REVIEW_ACCESS_UNVERIFIED");
  // Never use this checklist or an env flag to bypass the current guards.
  blockers.push("PRODUCTION_BOOT_GUARDED");
  return {activationAllowed:false,blockers};
}
