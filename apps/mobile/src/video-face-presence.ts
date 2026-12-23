/**
 * Pure privacy gate and ephemeral signal protocol for future native face
 * presence detection. It contains no pixels, landmarks, identity features, or
 * persistence. It is not wired to a detector or LiveKit track yet.
 */

export const FACE_PRESENCE_PROTOCOL_VERSION = 1 as const;
export const FACE_PRESENCE_MAX_AGE_MS = 1_500;
export const FACE_PRESENCE_MAX_FUTURE_SKEW_MS = 250;

export type FacePresenceWireMessage = {
  version: typeof FACE_PRESENCE_PROTOCOL_VERSION;
  callId: string;
  sessionId: string;
  replyToNonce: string;
  sequence: number;
  facePresent: boolean;
};

export type FacePresenceChallengeMessage = {
  version: typeof FACE_PRESENCE_PROTOCOL_VERSION;
  kind: "CHALLENGE";
  callId: string;
  sessionId: string;
  challengeNonce: string;
};

export type LocalFaceObservation = {
  callId: string;
  sessionId: string;
  sequence: number;
  observedAtMs: number;
  facePresent: boolean;
};

/** Transport identity and participant SID must come from the authenticated LiveKit callback, never the payload. */
export type AcceptedRemoteFacePresence = {
  callId: string;
  sessionId: string;
  replyToNonce: string;
  sequence: number;
  facePresent: boolean;
  receivedAtMs: number;
  sourceIdentity: string;
  sourceParticipantSid: string;
};

export type RemoteFacePresenceTransport = {
  connected: boolean;
  sourceIdentity: string;
  sourceParticipantSid: string;
};

export type FaceGateBlockReason =
  | "DISCONNECTED"
  | "REMOTE_SESSION_MISSING"
  | "CAMERA_OFF"
  | "DETECTOR_UNAVAILABLE"
  | "LOCAL_SAMPLE_MISSING"
  | "LOCAL_SAMPLE_STALE"
  | "LOCAL_FACE_ABSENT"
  | "REMOTE_SIGNAL_MISSING"
  | "REMOTE_SIGNAL_STALE"
  | "REMOTE_SESSION_MISMATCH"
  | "REMOTE_FACE_ABSENT"
  | "SIGNAL_SEND_FAILED";

export type FaceGateDecision =
  | { open: true; shouldPublishVideo: true; blockReason: null }
  | { open: false; shouldPublishVideo: false; blockReason: FaceGateBlockReason };

export function createFacePresenceWireMessage(input: {
  callId: string;
  sessionId: string;
  replyToNonce: string;
  sequence: number;
  facePresent: boolean;
}): FacePresenceWireMessage | null {
  if (!validOpaqueId(input.callId) || !validOpaqueId(input.sessionId) || !validOpaqueId(input.replyToNonce) || !validSequence(input.sequence) || typeof input.facePresent !== "boolean") return null;
  return { version: FACE_PRESENCE_PROTOCOL_VERSION, ...input };
}

export function createFacePresenceChallengeMessage(input: {
  callId: string;
  sessionId: string;
  challengeNonce: string;
}): FacePresenceChallengeMessage | null {
  if (!validOpaqueId(input.callId) || !validOpaqueId(input.sessionId) || !validOpaqueId(input.challengeNonce)) return null;
  return { version: FACE_PRESENCE_PROTOCOL_VERSION, kind: "CHALLENGE", ...input };
}

/** Accept a nonce challenge only from the current authenticated peer in this call room. */
export function acceptFacePresenceChallenge(input: {
  message: unknown;
  transport: RemoteFacePresenceTransport;
  expectedCallId: string;
  expectedRemoteIdentity: string;
  expectedRemoteParticipantSid: string;
}): { sessionId: string; challengeNonce: string } | null {
  if (!input.transport.connected || input.transport.sourceIdentity !== input.expectedRemoteIdentity || input.transport.sourceParticipantSid !== input.expectedRemoteParticipantSid) return null;
  const value = input.message;
  if (typeof value !== "object" || value === null) return null;
  const message = value as Partial<FacePresenceChallengeMessage>;
  if (message.version !== FACE_PRESENCE_PROTOCOL_VERSION || message.kind !== "CHALLENGE" || message.callId !== input.expectedCallId || !validOpaqueId(message.sessionId) || !validOpaqueId(message.challengeNonce)) return null;
  return { sessionId: message.sessionId, challengeNonce: message.challengeNonce };
}

/**
 * Accept only current-call data from the authenticated current peer transport.
 * Local receive time is authoritative for freshness; sender time is omitted.
 */
export function acceptRemoteFacePresence(input: {
  message: unknown;
  transport: RemoteFacePresenceTransport;
  expectedCallId: string;
  expectedRemoteIdentity: string;
  expectedRemoteParticipantSid: string;
  expectedReplyNonce: string;
  previous: AcceptedRemoteFacePresence | null;
  receivedAtMs: number;
}): AcceptedRemoteFacePresence | null {
  if (!input.transport.connected || !Number.isFinite(input.receivedAtMs)) return null;
  if (input.transport.sourceIdentity !== input.expectedRemoteIdentity || input.transport.sourceParticipantSid !== input.expectedRemoteParticipantSid) return null;
  const message = parseFacePresenceMessage(input.message);
  if (!message || message.callId !== input.expectedCallId) return null;
  if (message.replyToNonce !== input.expectedReplyNonce) return null;
  if (input.previous) {
    if (input.previous.callId !== input.expectedCallId || input.previous.sourceIdentity !== input.expectedRemoteIdentity || input.previous.sourceParticipantSid !== input.expectedRemoteParticipantSid) return null;
    if (input.previous.sessionId !== message.sessionId || message.sequence <= input.previous.sequence) return null;
  }
  return {
    callId: message.callId,
    sessionId: message.sessionId,
    replyToNonce: message.replyToNonce,
    sequence: message.sequence,
    facePresent: message.facePresent,
    receivedAtMs: input.receivedAtMs,
    sourceIdentity: input.transport.sourceIdentity,
    sourceParticipantSid: input.transport.sourceParticipantSid,
  };
}

export function deriveMutualFaceGate(input: {
  callId: string;
  localSessionId: string;
  localChallengeNonce: string;
  remoteSessionId: string | null;
  nowMs: number;
  connected: boolean;
  localCameraEnabled: boolean;
  localDetectorHealthy: boolean;
  localSignalSendHealthy: boolean;
  localObservation: LocalFaceObservation | null;
  remotePresence: AcceptedRemoteFacePresence | null;
  remoteIdentity: string | null;
  remoteParticipantSid: string | null;
}): FaceGateDecision {
  if (!input.connected) return closed("DISCONNECTED");
  if (!input.remoteIdentity || !input.remoteParticipantSid || !input.remoteSessionId) return closed("REMOTE_SESSION_MISSING");
  if (!input.localCameraEnabled) return closed("CAMERA_OFF");
  if (!input.localDetectorHealthy) return closed("DETECTOR_UNAVAILABLE");
  if (!input.localSignalSendHealthy) return closed("SIGNAL_SEND_FAILED");
  if (!input.localObservation) return closed("LOCAL_SAMPLE_MISSING");

  const local = input.localObservation;
  if (local.callId !== input.callId || local.sessionId !== input.localSessionId || !validSequence(local.sequence) || typeof local.facePresent !== "boolean") return closed("LOCAL_SAMPLE_MISSING");
  if (!isFresh(local.observedAtMs, input.nowMs)) return closed("LOCAL_SAMPLE_STALE");
  if (!local.facePresent) return closed("LOCAL_FACE_ABSENT");

  const remote = input.remotePresence;
  if (!remote) return closed("REMOTE_SIGNAL_MISSING");
  if (remote.callId !== input.callId || remote.sessionId !== input.remoteSessionId || remote.replyToNonce !== input.localChallengeNonce || remote.sourceIdentity !== input.remoteIdentity || remote.sourceParticipantSid !== input.remoteParticipantSid) return closed("REMOTE_SESSION_MISMATCH");
  if (!isFresh(remote.receivedAtMs, input.nowMs)) return closed("REMOTE_SIGNAL_STALE");
  if (!remote.facePresent) return closed("REMOTE_FACE_ABSENT");
  return { open: true, shouldPublishVideo: true, blockReason: null };
}

function parseFacePresenceMessage(value: unknown): FacePresenceWireMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const message = value as Partial<FacePresenceWireMessage>;
  if (message.version !== FACE_PRESENCE_PROTOCOL_VERSION || !validOpaqueId(message.callId) || !validOpaqueId(message.sessionId) || !validOpaqueId(message.replyToNonce) || !validSequence(message.sequence) || typeof message.facePresent !== "boolean") return null;
  return { version: FACE_PRESENCE_PROTOCOL_VERSION, callId: message.callId, sessionId: message.sessionId, replyToNonce: message.replyToNonce, sequence: message.sequence, facePresent: message.facePresent };
}

function isFresh(timestampMs: number, nowMs: number): boolean {
  if (!Number.isFinite(timestampMs) || !Number.isFinite(nowMs)) return false;
  const ageMs = nowMs - timestampMs;
  return ageMs >= -FACE_PRESENCE_MAX_FUTURE_SKEW_MS && ageMs <= FACE_PRESENCE_MAX_AGE_MS;
}

function validOpaqueId(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 160 && /^[a-zA-Z0-9._:-]+$/.test(value);
}

function validSequence(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function closed(blockReason: FaceGateBlockReason): FaceGateDecision {
  return { open: false, shouldPublishVideo: false, blockReason };
}
