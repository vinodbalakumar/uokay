import { ConflictException, ForbiddenException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { UserClaims } from "./current-user.decorator.js";
import { CALL_RECORDING_CONSENT_PURPOSE, CALL_RECORDING_CONSENT_VERSION } from "./call-recording-policy.js";
import { QA_AUDIO_RECORDING_RUNTIME_READY } from "./qa-audio-egress.js";
import { qaRtcPairAllowed } from "./qa-rtc-pair.js";
import { recordQaLifecycleTransition } from "./qa-recording-store.js";

/** Future call-entry service boundary; not exposed to HTTP while recording is unready.
 * A grant must be a distinct affirmative, recording-labelled client action.
 * Never call this automatically from normal call acceptance or account settings.
 */
export async function affirmQaCallRecording(
  tx: Prisma.TransactionClient,
  actor: UserClaims,
  callId: string,
  confirmation: { version: string; purpose: string; indicatorAcknowledged: boolean },
): Promise<void> {
  if (!QA_AUDIO_RECORDING_RUNTIME_READY) throw new ConflictException({ code: "QA_RECORDING_UNAVAILABLE", message: "Recording is not available." });
  if (confirmation.version !== CALL_RECORDING_CONSENT_VERSION ||
      confirmation.purpose !== CALL_RECORDING_CONSENT_PURPOSE ||
      confirmation.indicatorAcknowledged !== true) {
    throw new ForbiddenException({ code: "QA_RECORDING_CONSENT_REQUIRED", message: "Explicit current call recording consent is required." });
  }
  const policy = await tx.$queryRaw<Array<{ enabled: boolean }>>`
    SELECT "enabled" FROM "qa_audio_recording_policy" WHERE "id" = 1 FOR UPDATE`;
  if (policy[0]?.enabled !== true) throw new ConflictException({ code: "QA_RECORDING_DISABLED", message: "Recording is off." });
  const calls = await tx.$queryRaw<Array<{ initiatorId: string; receiverId: string | null; provider: string; status: string }>>`
    SELECT "initiatorId","receiverId","provider","status" FROM "call_sessions"
      WHERE "id" = ${callId}::uuid FOR UPDATE`;
  const call = calls[0];
  if (!call || call.status !== "ACTIVE" || call.provider !== "LIVEKIT_LOCAL" ||
      ![call.initiatorId, call.receiverId].includes(actor.sub) ||
      !(await qaRtcPairAllowed(tx, call.initiatorId, call.receiverId))) {
    throw new ForbiddenException({ code: "QA_RECORDING_NOT_ELIGIBLE", message: "This call cannot be recorded." });
  }
  // Recheck actual current session and most recent affirmative account consent under the user's lock.
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${actor.sub}::uuid FOR UPDATE`;
  const session = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "refresh_sessions"
    WHERE "id" = ${actor.sid}::uuid AND "userId" = ${actor.sub}::uuid AND "revokedAt" IS NULL
      AND ("expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP) FOR UPDATE`;
  const latest = await tx.callRecordingConsentEvent.findFirst({
    where: { userId: actor.sub }, orderBy: { revision: "desc" },
    select: { revision: true, action: true, version: true, purpose: true },
  });
  if (!session.length || latest?.action !== "GRANTED" || latest.version !== confirmation.version || latest.purpose !== confirmation.purpose) {
    throw new ForbiddenException({ code: "QA_RECORDING_CONSENT_REQUIRED", message: "Current recording consent is required." });
  }
  // One decision per participant per call. Withdrawal cannot be silently reversed in the same call.
  const inserted = await tx.$executeRaw`INSERT INTO "qa_audio_recording_affirmations"
    ("call_id","user_id","session_id","consent_revision","indicator_acknowledged")
    VALUES (${callId}::uuid,${actor.sub}::uuid,${actor.sid}::uuid,${latest.revision},TRUE)
    ON CONFLICT ("call_id","user_id") DO NOTHING`;
  if (inserted === 0) {
    const existing = await tx.$queryRaw<Array<{ sessionId: string; consentRevision: number; withdrawnAt: Date | null }>>`
      SELECT "session_id" AS "sessionId","consent_revision" AS "consentRevision","withdrawn_at" AS "withdrawnAt"
      FROM "qa_audio_recording_affirmations"
      WHERE "call_id" = ${callId}::uuid AND "user_id" = ${actor.sub}::uuid`;
    if (existing[0]?.sessionId !== actor.sid || existing[0]?.consentRevision !== latest.revision || existing[0]?.withdrawnAt !== null) {
      throw new ConflictException({ code: "QA_RECORDING_CONSENT_CLOSED", message: "This recording decision is no longer current." });
    }
  }
}

/** Withdrawal remains valid while runtime is OFF; the external stop job is durable.
 * Future caller must authenticate actor (UserAuthGuard) and run this in a transaction.
 * No participant may withdraw on behalf of another account.
 */
export async function withdrawQaCallRecording(tx: Prisma.TransactionClient, actor: UserClaims, callId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "qa_audio_recording_policy" WHERE "id" = 1 FOR UPDATE`;
  const calls = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "call_sessions" WHERE "id" = ${callId}::uuid
    AND ("initiatorId" = ${actor.sub}::uuid OR "receiverId" = ${actor.sub}::uuid) FOR UPDATE`;
  if (!calls.length) throw new ForbiddenException({ code: "QA_RECORDING_NOT_ELIGIBLE", message: "This call is not available." });
  const updated = await tx.$executeRaw`UPDATE "qa_audio_recording_affirmations"
    SET "withdrawn_at" = COALESCE("withdrawn_at", CURRENT_TIMESTAMP)
    WHERE "call_id" = ${callId}::uuid AND "user_id" = ${actor.sub}::uuid`;
  if (!updated) {
    const jobs = await tx.$queryRaw<Array<{callId:string}>>`
      SELECT "call_id" AS "callId" FROM "qa_audio_recording_jobs"
      WHERE "call_id" = ${callId}::uuid FOR UPDATE`;
    if (!jobs.length) return;
  }
  await recordQaLifecycleTransition(tx, callId, { type: "REVOKE_OR_END" });
}
