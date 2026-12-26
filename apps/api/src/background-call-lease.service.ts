import { ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { BACKGROUND_CALL_MAX_LEASE_MS } from "./background-call-eligibility.js";
import { configuration } from "./config.js";
import type { NativePushProvider } from "./native-push.service.js";

// No controlled end-to-end background delivery proof yet. A future reviewed release must explicitly change this.
export const BACKGROUND_PROVIDER_DELIVERY_PROVEN = false;
export async function lockBackgroundRecipient(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`);
}

/** Explicit request only. No implicit renewal on foreground/background transition. */
export async function grantBackgroundLease(tx: Prisma.TransactionClient, provider: NativePushProvider | undefined, userId: string, sessionId: string, installationId: string, registrationId: string, now = new Date()) {
  if (!BACKGROUND_PROVIDER_DELIVERY_PROVEN || !configuration.backgroundIncomingCallLeaseEnabled || !configuration.nativeIncomingCallPushEnabled || !provider) {
    throw new ServiceUnavailableException({ code: "BACKGROUND_CALL_UNAVAILABLE", message: "Background calls are not enabled." });
  }
  await lockBackgroundRecipient(tx, userId);
  const registration = await tx.nativePushRegistration.findFirst({
    where: { id: registrationId, userId, sessionId, installationId, authorizedEvents: { has: "INCOMING_CALL" },
      session: { userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      user: { status: "ACTIVE", presencePreference: "ONLINE", acceptedPrivacyAt: { not: null }, OR: [{ audioCallsEnabled: true }, { videoCallsEnabled: true }] } },
    select: { id: true, provider: true, environment: true, session: { select: { expiresAt: true } }, user: { select: { dateOfBirth: true } } },
  });
  const adultCutoff = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  if (!registration || !registration.user.dateOfBirth || registration.user.dateOfBirth > adultCutoff ||
      !provider.supports(registration.provider, registration.environment)) {
    throw new ForbiddenException({ code: "BACKGROUND_CALL_REGISTRATION_INVALID", message: "An active, authorized call notification registration is required." });
  }
  const expiresAt = new Date(Math.min(now.getTime() + BACKGROUND_CALL_MAX_LEASE_MS, registration.session.expiresAt?.getTime() ?? Infinity));
  if (expiresAt <= now) throw new ForbiddenException({ code: "BACKGROUND_CALL_REGISTRATION_INVALID", message: "The session expired." });
  // Refresh registration timestamp on explicit lease grant only, so older registrations cannot authorize a future lease.
  await tx.nativePushRegistration.update({ where: { id: registrationId }, data: { updatedAt: now } });
  await tx.backgroundCallLease.upsert({ where: { registrationId }, create: { registrationId, userId, sessionId, installationId, issuedAt: now, expiresAt }, update: { userId, sessionId, installationId, issuedAt: now, expiresAt, revokedAt: null, waitingLeaseId: null, waitingMode: null, waitingTokenHash: null } });
  return { expiresAt: expiresAt.toISOString() };
}

/** Revocation remains callable even when grant is disabled, and is scoped to
 * the exact active session and installation rather than a global preference. */
export async function revokeBackgroundLease(tx: Prisma.TransactionClient, userId: string, sessionId: string, installationId: string, registrationId: string, now = new Date()) {
  await lockBackgroundRecipient(tx, userId);
  await tx.backgroundCallLease.updateMany({ where: { registrationId, userId, sessionId, installationId, revokedAt: null }, data: { revokedAt: now } });
  return { revoked: true as const };
}
