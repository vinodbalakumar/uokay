/**
 * Candidate policy for a future direct-call background receive lease.
 * Deliberately not wired to call admission until transactional delivery, opt-in
 * storage, and controlled device delivery evidence are implemented.
 */
export const BACKGROUND_CALL_MAX_LEASE_MS = 30 * 60_000;

export type BackgroundCallEligibility = {
  enabled: boolean;
  providerDeliveryProven: boolean;
  providerReady: boolean;
  directKnownPeer: boolean;
  callerForegroundEligible: boolean;
  blocked: boolean;
  busy: boolean;
  receiverActiveAdult: boolean;
  modeEnabled: boolean;
  presenceAllowsIncoming: boolean;
  now: number;
  lease: null | {
    explicitOptIn: boolean;
    userId: string;
    sessionId: string;
    installationId: string;
    issuedAt: number;
    expiresAt: number;
  };
  registration: null | {
    userId: string;
    sessionId: string;
    installationId: string;
    incomingAuthorized: boolean;
    sessionRevoked: boolean;
    sessionExpiresAt: number | null;
    updatedAt: number;
  };
  receiverId: string;
};

export function permitsBackgroundDirectCall(input: BackgroundCallEligibility): boolean {
  const { lease, registration, now } = input;
  if (!input.enabled || !input.providerDeliveryProven || !input.providerReady ||
      !input.directKnownPeer || !input.callerForegroundEligible || input.blocked || input.busy ||
      !input.receiverActiveAdult || !input.modeEnabled || !input.presenceAllowsIncoming ||
      !lease || !registration || !lease.explicitOptIn || !registration.incomingAuthorized ||
      registration.sessionRevoked) return false;
  if (!input.receiverId || !lease.sessionId || !lease.installationId ||
      lease.userId !== input.receiverId || registration.userId !== input.receiverId ||
      registration.sessionId !== lease.sessionId || registration.installationId !== lease.installationId) return false;
  if (![now, lease.issuedAt, lease.expiresAt, registration.updatedAt].every(Number.isFinite) ||
      lease.issuedAt > now || lease.expiresAt <= now ||
      lease.expiresAt - lease.issuedAt > BACKGROUND_CALL_MAX_LEASE_MS ||
      registration.updatedAt > now || registration.updatedAt < lease.issuedAt) return false;
  return registration.sessionExpiresAt === null ||
    (Number.isFinite(registration.sessionExpiresAt) && registration.sessionExpiresAt > now);
}

/** Build one row for an already validated ringing call while its transaction
 * still holds participant locks. Do not insert this row outside that transaction.
 * Worker and live admission remain disabled until delivery proof exists. */
export function planBackgroundCallDelivery(
  input: BackgroundCallEligibility,
  call: { id: string; receiverId: string | null; status: string; createdAt: number },
  registrationId: string,
) {
  if (!permitsBackgroundDirectCall(input) || call.status !== "RINGING" ||
      !call.id || !registrationId || call.receiverId !== input.receiverId ||
      !Number.isFinite(call.createdAt) || call.createdAt > input.now) return null;
  const expiresAt = Math.min(call.createdAt + 30_000, input.lease!.expiresAt);
  if (expiresAt <= input.now) return null;
  return {
    callId: call.id, registrationId, recipientUserId: input.receiverId,
    sessionId: input.registration!.sessionId, installationId: input.registration!.installationId,
    idempotencyKey: `incoming:${call.id}:${registrationId}`,
    availableAt: new Date(input.now), expiresAt: new Date(expiresAt),
  };
}
