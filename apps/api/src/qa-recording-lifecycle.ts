/**
 * Durable state transition contract for a future QA recording job store/outbox.
 * Persist the transition and its command atomically BEFORE executing each SDK call.
 * The runtime gate remains OFF; there is no worker consuming these commands today.
 * A room permits at most one recording intent for the entire call. No automatic retry of start.
 */
export type QaRecordingJob = {
  phase: "IDLE" | "STARTING" | "RECORDING" | "STOPPING" | "STOPPED";
  egressId: string | null;
  /** Unknown start outcome prevents declaring STOPPED until conclusively reconciled. */
  startOutcomePending: boolean;
};
export type QaRecordingEvent =
  | { type: "REQUEST_START"; eligible: boolean }
  | { type: "START_CONFIRMED"; egressId: string }
  | { type: "START_UNCERTAIN" }
  | { type: "START_DEFINITIVELY_REJECTED" }
  | { type: "REVOKE_OR_END" }
  | { type: "PROVIDER_ACTIVE"; egressId: string }
  | { type: "PROVIDER_TERMINAL"; egressId: string }
  | { type: "CONFIRMED_NO_JOB" };
export type QaRecordingCommand =
  | { kind: "START_ONCE" }
  | { kind: "RECONCILE_ROOM" }
  | { kind: "STOP"; egressId: string };

export const initialQaRecordingJob: QaRecordingJob = Object.freeze({
  phase: "IDLE", egressId: null, startOutcomePending: false,
});
type Transition = { job: QaRecordingJob; commands: QaRecordingCommand[] };

export function transitionQaRecordingJob(job: QaRecordingJob, event: QaRecordingEvent): Transition {
  const unchanged = (): Transition => ({ job, commands: [] });
  const stop = (id: string | null, pending: boolean): Transition => ({
    job: { phase: "STOPPING", egressId: id, startOutcomePending: pending },
    commands: id ? [{ kind: "STOP", egressId: id }] : [{ kind: "RECONCILE_ROOM" }],
  });
  const stopped = (): Transition => ({ job: { phase: "STOPPED", egressId: null, startOutcomePending: false }, commands: [] });
  switch (event.type) {
    case "REQUEST_START":
      if (job.phase !== "IDLE" || !event.eligible) return unchanged();
      return { job: { phase: "STARTING", egressId: null, startOutcomePending: true }, commands: [{ kind: "START_ONCE" }] };
    case "REVOKE_OR_END":
      if (job.phase === "STOPPED") return unchanged();
      if (job.phase === "IDLE") return stopped();
      return stop(job.egressId, job.startOutcomePending);
    case "START_CONFIRMED":
    case "PROVIDER_ACTIVE":
      if (!event.egressId) return unchanged();
      // A late or unexpected Egress job is always stopped, never treated as consent.
      if (job.phase === "IDLE" || job.phase === "STOPPING" || job.phase === "STOPPED") {
        // A list observation does not prove the original in-flight RPC has resolved.
        return stop(event.egressId, event.type === "PROVIDER_ACTIVE" && job.startOutcomePending);
      }
      if (job.egressId && job.egressId !== event.egressId) {
        // Multiple jobs violate the one-intent invariant; stop both and reconcile the room.
        return {
          job: { ...job, phase: "STOPPING", startOutcomePending: true },
          commands: [{ kind: "STOP", egressId: job.egressId }, { kind: "STOP", egressId: event.egressId }, { kind: "RECONCILE_ROOM" }],
        };
      }
      return { job: { phase: "RECORDING", egressId: event.egressId, startOutcomePending: false }, commands: [] };
    case "START_UNCERTAIN":
      if (job.phase !== "STARTING" && job.phase !== "STOPPING") return unchanged();
      // Uncertainty fails closed; do not keep a job discovered after a timeout running.
      return stop(job.egressId, true);
    case "START_DEFINITIVELY_REJECTED":
      if ((job.phase === "STARTING" || job.phase === "STOPPING") && !job.egressId) return stopped();
      return unchanged();
    case "PROVIDER_TERMINAL":
      if (job.egressId !== event.egressId) return unchanged();
      if (job.phase !== "RECORDING" && job.phase !== "STOPPING") return unchanged();
      return job.startOutcomePending
        ? { job: { phase: "STOPPING", egressId: null, startOutcomePending: true }, commands: [{ kind: "RECONCILE_ROOM" }] }
        : stopped();
    case "CONFIRMED_NO_JOB":
      // Only authoritative proof that no start remains in flight may trigger this event.
      // One empty list after a timed-out RPC is NOT sufficient.
      if (job.phase !== "STOPPING" || job.egressId) return unchanged();
      return stopped();
  }
}
