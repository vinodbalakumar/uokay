import { ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import type { Prisma, NativePushProvider as ProviderName, NativePushEnvironment } from "@prisma/client";
import { BACKGROUND_PROVIDER_DELIVERY_PROVEN, lockBackgroundRecipient } from "./background-call-lease.service.js";
import { configuration } from "./config.js";
import { validWaitingBinding } from "./background-waiting-policy.js";

export type PushReadiness = (provider: ProviderName, environment: NativePushEnvironment) => boolean;
export function backgroundWaitingReady() {
  return BACKGROUND_PROVIDER_DELIVERY_PROVEN && configuration.backgroundWaitingRoomEnabled &&
    configuration.backgroundIncomingCallLeaseEnabled && configuration.nativeIncomingCallPushEnabled &&
    configuration.durableDirectIncomingCallPushEnabled;
}
const adult = (dob: Date | null, now: Date) => !!dob && dob <= new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));

export async function grantBackgroundWaiting(tx: Prisma.TransactionClient, userId: string, sessionId: string, waitingId: string, installationId: string, registrationId: string, ready: PushReadiness, now = new Date()) {
  if (!backgroundWaitingReady()) throw new ServiceUnavailableException({ code: "BACKGROUND_WAITING_UNAVAILABLE", message: "Background Waiting Room alerts are not enabled." });
  await lockBackgroundRecipient(tx, userId);
  const r = await tx.nativePushRegistration.findFirst({
    where: { id: registrationId, userId, sessionId, installationId, authorizedEvents: { has: "INCOMING_CALL" },
      session: { userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      user: { status: "ACTIVE", presencePreference: "ONLINE", acceptedPrivacyAt: { not: null }, offlineSinceAt: null,
        lastSeenAt: { gt: new Date(now.getTime() - 5 * 60_000) }, waitingCallLeaseId: waitingId, waitingCallExpiresAt: { gt: now }, waitingCallDirectAudioJoin: false } },
    include: { session: true, user: true },
  });
  const mode = r?.user.waitingCallMode;
  if (!r || !mode || !adult(r.user.dateOfBirth, now) || !(mode === "AUDIO" ? r.user.audioCallsEnabled : r.user.videoCallsEnabled) || !ready(r.provider, r.environment)) {
    throw new ForbiddenException({ code: "BACKGROUND_WAITING_INVALID", message: "Join an available Waiting Room and enable call alerts on this device." });
  }
  if (await tx.callSession.findFirst({ where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] }, OR: [{ initiatorId: userId }, { receiverId: userId }] }, select: { id: true } })) throw new ForbiddenException({ code: "BACKGROUND_WAITING_BUSY", message: "End your current call first." });
  const expiresAt = new Date(Math.min(now.getTime() + 30 * 60_000, r.session.expiresAt?.getTime() ?? Infinity));
  if (expiresAt <= now) throw new ForbiddenException({ code: "BACKGROUND_WAITING_INVALID", message: "The session expired." });
  // One explicit waiting choice, one installation. Revoke older background grants.
  await tx.backgroundCallLease.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
  const binding = { userId, sessionId, installationId, issuedAt: now, expiresAt, revokedAt: null, waitingLeaseId: waitingId, waitingMode: mode, waitingTokenHash: r.tokenHash };
  await tx.backgroundCallLease.upsert({ where: { registrationId }, create: { registrationId, ...binding }, update: binding });
  // Do not extend the ordinary foreground lease: its short TTL remains independent.
  return { id: waitingId, mode, expiresAt: expiresAt.toISOString(), backgroundEnabled: true as const };
}

/** Exact lease must be re-read under participant locks for admission, and
 * independently rechecked before dispatch/accept. No presence mutation. */
export async function readBackgroundWaiting(tx: Prisma.TransactionClient, registrationId: string, mode: "AUDIO" | "VIDEO", ready: PushReadiness, now = new Date()) {
  if (!backgroundWaitingReady()) return null;
  const l = await tx.backgroundCallLease.findUnique({ where: { registrationId }, include: { registration: { include: { user: true, session: true } } } });
  if (!l) return null;
  const r = l.registration, u = r.user;
  if (r.session.userId !== l.userId || !u.acceptedPrivacyAt || u.waitingCallDirectAudioJoin) return null;
  const valid = validWaitingBinding({
    enabled: true, providerReady: ready(r.provider, r.environment), deliveryProven: BACKGROUND_PROVIDER_DELIVERY_PROVEN, now: now.getTime(),
    expectedMode: mode, receiverId: u.id, sessionId: r.sessionId, installationId: r.installationId,
    lease: { ...l, issuedAt: l.issuedAt.getTime(), expiresAt: l.expiresAt.getTime(), revokedAt: l.revokedAt?.getTime() ?? null },
    registration: { ...r, updatedAt: r.updatedAt.getTime(), authorized: r.authorizedEvents.includes("INCOMING_CALL"), sessionRevoked: !!r.session.revokedAt, sessionExpiresAt: r.session.expiresAt?.getTime() ?? null },
    receiver: { waitingLeaseId: u.waitingCallLeaseId, waitingMode: u.waitingCallMode, waitingExpiresAt: u.waitingCallExpiresAt?.getTime() ?? null, activeAdult: u.status === "ACTIVE" && adult(u.dateOfBirth, now), manualOnline: u.presencePreference === "ONLINE", modeAllowed: mode === "AUDIO" ? u.audioCallsEnabled : u.videoCallsEnabled },
  });
  return valid ? l : null;
}
