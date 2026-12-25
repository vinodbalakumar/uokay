import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { QA_AUDIO_RECORDING_RUNTIME_READY } from "./qa-audio-egress.js";
import { initialQaRecordingJob, transitionQaRecordingJob, type QaRecordingEvent, type QaRecordingJob } from "./qa-recording-lifecycle.js";

type Tx = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;

/** Caller must supply the SAME transaction for row lock, state update and command insertion.
 * This is not registered as a runtime job worker. START never becomes available while hard OFF.
 */
export async function recordQaLifecycleTransition(tx: Tx, callId: string, event: QaRecordingEvent): Promise<QaRecordingJob> {
  if (event.type === "REQUEST_START" && (!QA_AUDIO_RECORDING_RUNTIME_READY || !event.eligible)) {
    return initialQaRecordingJob;
  }
  await tx.$executeRaw`INSERT INTO "qa_audio_recording_jobs"
    ("call_id","phase","start_outcome_pending") VALUES (${callId}::uuid,'IDLE',FALSE)
    ON CONFLICT ("call_id") DO NOTHING`;
  const rows = await tx.$queryRaw<Array<QaRecordingJob>>`
    SELECT "phase", "egress_id" AS "egressId", "start_outcome_pending" AS "startOutcomePending"
    FROM "qa_audio_recording_jobs" WHERE "call_id" = ${callId}::uuid FOR UPDATE`;
  const current = rows[0];
  if (!current || !["IDLE","STARTING","RECORDING","STOPPING","STOPPED"].includes(current.phase)) throw new Error("QA recording state unavailable.");
  const transition = transitionQaRecordingJob(current, event);
  const next = transition.job;
  if (next !== current) {
    const updated = await tx.$executeRaw`UPDATE "qa_audio_recording_jobs"
      SET "phase" = ${next.phase}, "egress_id" = ${next.egressId},
      "start_outcome_pending" = ${next.startOutcomePending}, "updated_at" = CURRENT_TIMESTAMP
      WHERE "call_id" = ${callId}::uuid`;
    if (updated !== 1) throw new Error("QA recording state update failed.");
  }
  for (const command of transition.commands) {
    const id = randomUUID();
    const egressId = command.kind === "STOP" ? command.egressId : null;
    // The locked job serializes command insertion. Retrying a STOP after a completed STOP
    // is okay; pending duplicates are coalesced. START_ONCE also has a database unique index.
    await tx.$executeRaw`INSERT INTO "qa_audio_recording_commands" ("id","call_id","kind","egress_id")
      SELECT ${id}::uuid, ${callId}::uuid, ${command.kind}, ${egressId}
      WHERE NOT EXISTS (
        SELECT 1 FROM "qa_audio_recording_commands"
        WHERE "call_id" = ${callId}::uuid AND "kind" = ${command.kind}
          AND "egress_id" IS NOT DISTINCT FROM ${egressId}::text AND "completed_at" IS NULL
      ) ON CONFLICT DO NOTHING`;
  }
  return next;
}
