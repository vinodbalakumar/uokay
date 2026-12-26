import { Prisma } from "@prisma/client";
import { exactPushTokenBinding, InvalidNativePushTokenError, type NativePushProvider } from "./native-push.service.js";
import type { PrismaService } from "./prisma.service.js";
import { readBackgroundWaiting } from "./background-waiting.service.js";
import { configuration } from "./config.js";

/** Direct foreground ring only. Must execute in the same transaction as ring
 * creation while participant locks are held. Background admission not enabled. */
export async function enqueueDirectRingPush(tx: Prisma.TransactionClient, call: { id: string; receiverId: string | null; createdAt: Date }, now = new Date()) {
  if (!configuration.nativeIncomingCallPushEnabled || !configuration.durableDirectIncomingCallPushEnabled || !call.receiverId) return;
  const expiresAt = new Date(call.createdAt.getTime() + 30_000);
  if (expiresAt <= now) return;
  const registrations = await tx.nativePushRegistration.findMany({
    where: { userId: call.receiverId, authorizedEvents: { has: "INCOMING_CALL" },
      session: { userId: call.receiverId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
    select: { id: true, userId: true, sessionId: true, installationId: true },
  });
  if (!registrations.length) return;
  await tx.incomingCallPushDelivery.createMany({
    data: registrations.map(row => ({
      callId: call.id, registrationId: row.id, recipientUserId: row.userId, sessionId: row.sessionId, installationId: row.installationId,
      idempotencyKey: `incoming:${call.id}:${row.id}`, availableAt: now, expiresAt,
    })), skipDuplicates: true,
  });
}

/** Durable bounded dispatch, separate from favourite notifications. Never retry
 * an ambiguous provider result beyond the ring deadline. Revalidate exact
 * recipient registration and current ringing state, without reopening a call. */
export async function processDirectRingPush(prisma: PrismaService, provider: NativePushProvider, decrypt: (row: { tokenCiphertext: string; tokenNonce: string; tokenTag: string; encryptionVersion: number }) => string) {
  if (!configuration.nativeIncomingCallPushEnabled || !configuration.durableDirectIncomingCallPushEnabled) return;
  const now = new Date();
  await prisma.incomingCallPushDelivery.updateMany({ where: { expiresAt: { lte: now }, status: { in: ["PENDING", "RETRY", "PROCESSING"] } }, data: { status: "EXPIRED", leaseUntil: null } });
  const claimUntil = new Date(now.getTime() + 45_000);
  const claimed = await prisma.$transaction(tx => tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    WITH due AS (
      SELECT "id" FROM "incoming_call_push_deliveries"
      WHERE "expires_at" > ${now}
        AND (("status" IN ('PENDING', 'RETRY') AND "available_at" <= ${now})
          OR ("status" = 'PROCESSING' AND "lease_until" < ${now}))
      ORDER BY "expires_at" FOR UPDATE SKIP LOCKED LIMIT 10
    )
    UPDATE "incoming_call_push_deliveries" AS d
    SET "status" = 'PROCESSING', "lease_until" = ${claimUntil}, "attempts" = d."attempts" + 1
    FROM due WHERE d."id" = due."id" RETURNING d."id"
  `));
  for (const { id } of claimed) {
    const finish = async (status: "CANCELLED" | "EXPIRED" | "DELIVERED" | "FAILED") => {
      await prisma.incomingCallPushDelivery.updateMany({ where: { id, status: "PROCESSING", leaseUntil: claimUntil },
        data: { status, leaseUntil: null, ...(status === "DELIVERED" ? { sentAt: new Date() } : {}) } });
    };
    let sentBinding:ReturnType<typeof exactPushTokenBinding>|null=null;
    try {
      const current = new Date();
      const row = await prisma.incomingCallPushDelivery.findUnique({ where: { id }, include: {
        registration: { include: { session: true, user: true } }, call: { include: { initiator: true } },
      } });
      if (!row || row.expiresAt <= current) { await finish("EXPIRED"); continue; }
      const r = row.registration; const call = row.call;
      const adultCutoff = new Date(Date.UTC(current.getUTCFullYear() - 18, current.getUTCMonth(), current.getUTCDate()));
      if (!r || r.userId !== row.recipientUserId || r.sessionId !== row.sessionId ||
          r.installationId !== row.installationId || r.session.userId !== row.recipientUserId ||
          r.session.revokedAt || (r.session.expiresAt && r.session.expiresAt <= current) ||
          !r.authorizedEvents.includes("INCOMING_CALL") || r.user.status !== "ACTIVE" ||
          r.user.presencePreference !== "ONLINE" || !r.user.dateOfBirth || r.user.dateOfBirth > adultCutoff ||
          (call.mode === "AUDIO" ? !r.user.audioCallsEnabled : !r.user.videoCallsEnabled) ||
          call.receiverId !== row.recipientUserId || call.status !== "RINGING" ||
          call.initiator.status !== "ACTIVE" || !call.initiator.dateOfBirth || call.initiator.dateOfBirth > adultCutoff ||
          call.initiator.presencePreference !== "ONLINE" || !provider.supports(r.provider, r.environment)) { await finish("CANCELLED"); continue; }
      if (call.receiverBackgroundRegistrationId) {
        if (call.receiverBackgroundRegistrationId !== r.id || !call.receiverWaitingLeaseId ||
            call.initiator.offlineSinceAt !== null || !call.initiator.lastSeenAt || call.initiator.lastSeenAt <= new Date(current.getTime() - 5 * 60_000)) { await finish("CANCELLED"); continue; }
        const binding = await readBackgroundWaiting(prisma, r.id, call.mode, (p, e) => provider.supports(p, e), current);
        if (!binding || binding.waitingLeaseId !== call.receiverWaitingLeaseId || binding.sessionId !== row.sessionId || binding.installationId !== row.installationId) { await finish("CANCELLED"); continue; }
      }
      const parties: [string, string] = [call.initiatorId, row.recipientUserId];
      const [blocked, busy, stillRinging, exact] = await Promise.all([
        prisma.userBlock.findFirst({ where: { OR: [{ blockerId: parties[0], blockedId: parties[1] }, { blockerId: parties[1], blockedId: parties[0] }] }, select: { id: true } }),
        prisma.callSession.findFirst({ where: { id: { not: call.id }, status: { in: ["QUEUED", "RINGING", "ACTIVE"] }, OR: [{ initiatorId: { in: parties } }, { receiverId: { in: parties } }] }, select: { id: true } }),
        prisma.callSession.findFirst({ where: { id: call.id, status: "RINGING", receiverId: row.recipientUserId }, select: { id: true } }),
        prisma.nativePushRegistration.findFirst({ where: { id: r.id, userId: row.recipientUserId, sessionId: row.sessionId, installationId: row.installationId, tokenHash: r.tokenHash,
          authorizedEvents: { has: "INCOMING_CALL" }, session: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: current } }] },
          user: { status: "ACTIVE", presencePreference: "ONLINE", ...(call.mode === "AUDIO" ? { audioCallsEnabled: true } : { videoCallsEnabled: true }) } }, select: { id: true } }),
      ]);
      if (blocked || busy || !stillRinging || !exact) { await finish("CANCELLED"); continue; }
      if (row.expiresAt.getTime() <= Date.now()) { await finish("EXPIRED"); continue; }
      if (call.receiverBackgroundRegistrationId) {
        const last = await readBackgroundWaiting(prisma, r.id, call.mode, (p, e) => provider.supports(p, e), new Date());
        if (!last || last.waitingLeaseId !== call.receiverWaitingLeaseId || last.sessionId !== row.sessionId || last.installationId !== row.installationId) { await finish("CANCELLED"); continue; }
      }
      sentBinding=exactPushTokenBinding(r);
      await provider.send({ provider: r.provider, environment: r.environment, token: decrypt(r), event: "INCOMING_CALL", payload: { route: "call", callId: call.id }, idempotencyKey: row.idempotencyKey, expiresAt: row.expiresAt });
      await finish("DELIVERED");
    } catch(error) {
      if(error instanceof InvalidNativePushTokenError&&sentBinding){
        // The provider rejected precisely this token. A concurrent rotation or
        // session replacement must not lose the newer registration.
        await prisma.nativePushRegistration.deleteMany({where:sentBinding});
        await finish("CANCELLED");
      } else {
        // Bounded at-most-one worker send attempt. Do not retry an ambiguous send.
        await finish("FAILED");
      }
    }
  }
}