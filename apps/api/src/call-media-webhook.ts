import type { CallMediaStatus } from "@uokay/contracts";

export interface CallMediaWebhookEventView {
  id: string;
  createdAt: bigint;
  event: string;
  room?: { name?: string };
  participant?: { identity?: string };
  track?: { source?: number };
}

export interface CallMediaWebhookTarget {
  id: string;
  provider: string;
  status: string;
  mode: "AUDIO" | "VIDEO";
  initiatorId: string;
  receiverId: string | null;
}

export type CallMediaWebhookAction =
  | { kind: "PRESENCE"; userId: string; present: boolean; eventAt: bigint }
  | { kind: "ROOM_FINISHED"; eventAt: bigint }
  | { kind: "TRACK_EVENT_ONLY" }
  | { kind: "IGNORED" };

/** Validates the provider event against the exact persisted call without treating tracks as delivery proof. */
export function classifyCallMediaWebhook(
  event: CallMediaWebhookEventView,
  call: CallMediaWebhookTarget,
  allowedTrackSources: readonly number[],
): CallMediaWebhookAction | null {
  if (!event.id.trim() || event.createdAt < 0n || event.room?.name !== call.id) return null;
  if (call.provider !== "LIVEKIT_LOCAL" || !call.receiverId) return null;

  if (event.event === "room_finished") return call.status === "ACTIVE" ? { kind: "ROOM_FINISHED", eventAt: event.createdAt } : { kind: "IGNORED" };

  const identity = event.participant?.identity;
  if (event.event === "participant_joined" || event.event === "participant_left") {
    if (!identity || (identity !== call.initiatorId && identity !== call.receiverId)) return null;
    if (call.status !== "ACTIVE") return { kind: "IGNORED" };
    return { kind: "PRESENCE", userId: identity, present: event.event === "participant_joined", eventAt: event.createdAt };
  }

  if (event.event === "track_published" || event.event === "track_unpublished") {
    if (!identity || (identity !== call.initiatorId && identity !== call.receiverId) || event.track?.source === undefined) return null;
    if (!allowedTrackSources.includes(event.track.source)) return null;
    if (call.status !== "ACTIVE") return { kind: "IGNORED" };
    // Provider publication acknowledges track setup only. It does not prove RTP delivery.
    return { kind: "TRACK_EVENT_ONLY" };
  }

  return { kind: "IGNORED" };
}

export interface ProviderPresenceState {
  present: boolean | null;
  eventAt: bigint | null;
}

export function summarizeCallMediaStatus(input: {
  status: string;
  provider: string;
  receiverId: string | null;
  initiatorProviderPresent: boolean | null;
  receiverProviderPresent: boolean | null;
}): CallMediaStatus {
  const signalingActive = input.status === "ACTIVE";
  if (!signalingActive || input.provider !== "LIVEKIT_LOCAL" || input.receiverId === null) {
    return { signalingActive, providerParticipants: "UNAVAILABLE", mediaDelivery: "UNVERIFIED", billingEnabled: false };
  }
  const states = [input.initiatorProviderPresent, input.receiverProviderPresent];
  const providerParticipants = states.every((present) => present === true)
    ? "BOTH"
    : states.every((present) => present === false)
      ? "NONE"
      : states.some((present) => present === true) && states.every((present) => present !== null)
        ? "PARTIAL"
        : "UNKNOWN";
  return { signalingActive, providerParticipants, mediaDelivery: "UNVERIFIED", billingEnabled: false };
}

/** Apply only newer provider events; same-second contradictions become unknown until a later event. */
export function applyProviderPresenceEvent(
  previous: ProviderPresenceState,
  eventAt: bigint,
  present: boolean,
): ProviderPresenceState {
  if (previous.eventAt === null || eventAt > previous.eventAt) return { present, eventAt };
  if (eventAt < previous.eventAt) return previous;
  if (previous.present === null || previous.present === present) return previous;
  return { present: null, eventAt };
}

