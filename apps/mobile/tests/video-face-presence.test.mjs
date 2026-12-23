import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptFacePresenceChallenge,
  acceptRemoteFacePresence,
  createFacePresenceChallengeMessage,
  createFacePresenceWireMessage,
  deriveMutualFaceGate,
  FACE_PRESENCE_MAX_AGE_MS,
} from '../src/video-face-presence.ts';

const callId = 'call-12345678';
const localSessionId = 'local-session-123';
const remoteSessionId = 'remote-session-456';
const remoteIdentity = 'peer-identity-123';
const remoteSid = 'PA_peer-session-123';
const challengeNonce = 'fresh-challenge-nonce-123';
const now = 10_000;

function acceptedRemote(overrides = {}) {
  return {
    callId,
    sessionId: remoteSessionId,
    replyToNonce: challengeNonce,
    sequence: 3,
    facePresent: true,
    receivedAtMs: now,
    sourceIdentity: remoteIdentity,
    sourceParticipantSid: remoteSid,
    ...overrides,
  };
}

function localObservation(overrides = {}) {
  return {
    callId,
    sessionId: localSessionId,
    sequence: 8,
    observedAtMs: now,
    facePresent: true,
    ...overrides,
  };
}

function gate(overrides = {}) {
  return deriveMutualFaceGate({
    callId,
    localSessionId,
    localChallengeNonce: challengeNonce,
    remoteSessionId,
    nowMs: now,
    connected: true,
    localCameraEnabled: true,
    localDetectorHealthy: true,
    localSignalSendHealthy: true,
    localObservation: localObservation(),
    remotePresence: acceptedRemote(),
    remoteIdentity,
    remoteParticipantSid: remoteSid,
    ...overrides,
  });
}

test('mutual gate opens only with fresh local and authenticated remote presence', () => {
  assert.deepEqual(gate(), { open: true, shouldPublishVideo: true, blockReason: null });
});

test('missing, absent, stale, or wrong-call local face observations close the gate', () => {
  assert.equal(gate({ localObservation: null }).blockReason, 'LOCAL_SAMPLE_MISSING');
  assert.equal(gate({ localObservation: localObservation({ facePresent: false }) }).blockReason, 'LOCAL_FACE_ABSENT');
  assert.equal(gate({ localObservation: localObservation({ observedAtMs: now - FACE_PRESENCE_MAX_AGE_MS - 1 }) }).blockReason, 'LOCAL_SAMPLE_STALE');
  assert.equal(gate({ localObservation: localObservation({ callId: 'another-call-123' }) }).blockReason, 'LOCAL_SAMPLE_MISSING');
  assert.equal(gate({ localObservation: localObservation({ sessionId: 'old-session-123' }) }).blockReason, 'LOCAL_SAMPLE_MISSING');
});

test('camera off, detector error, signal send failure, and disconnect fail closed', () => {
  assert.equal(gate({ localCameraEnabled: false }).blockReason, 'CAMERA_OFF');
  assert.equal(gate({ localDetectorHealthy: false }).blockReason, 'DETECTOR_UNAVAILABLE');
  assert.equal(gate({ localSignalSendHealthy: false }).blockReason, 'SIGNAL_SEND_FAILED');
  assert.equal(gate({ connected: false }).blockReason, 'DISCONNECTED');
});

test('missing, absent, stale, cross-call, and cross-session peer state closes both publish gate', () => {
  assert.equal(gate({ remotePresence: null }).blockReason, 'REMOTE_SIGNAL_MISSING');
  assert.equal(gate({ remotePresence: acceptedRemote({ facePresent: false }) }).blockReason, 'REMOTE_FACE_ABSENT');
  assert.equal(gate({ remotePresence: acceptedRemote({ receivedAtMs: now - FACE_PRESENCE_MAX_AGE_MS - 1 }) }).blockReason, 'REMOTE_SIGNAL_STALE');
  assert.equal(gate({ remotePresence: acceptedRemote({ callId: 'another-call-123' }) }).blockReason, 'REMOTE_SESSION_MISMATCH');
  assert.equal(gate({ remotePresence: acceptedRemote({ sessionId: 'old-session-123' }) }).blockReason, 'REMOTE_SESSION_MISMATCH');
  for (const decision of [
    gate({ localObservation: localObservation({ facePresent: false }) }),
    gate({ remotePresence: acceptedRemote({ facePresent: false }) }),
    gate({ connected: false }),
  ]) assert.equal(decision.shouldPublishVideo, false);
});

test('wire messages carry only boolean presence and reject malformed identity or counters', () => {
  assert.deepEqual(createFacePresenceWireMessage({ callId, sessionId: localSessionId, replyToNonce: challengeNonce, sequence: 1, facePresent: true }), {
    version: 1, callId, sessionId: localSessionId, replyToNonce: challengeNonce, sequence: 1, facePresent: true,
  });
  assert.equal(createFacePresenceWireMessage({ callId: 'short', sessionId: localSessionId, replyToNonce: challengeNonce, sequence: 1, facePresent: true }), null);
  assert.equal(createFacePresenceWireMessage({ callId, sessionId: localSessionId, replyToNonce: 'short', sequence: 1, facePresent: true }), null);
  assert.equal(createFacePresenceWireMessage({ callId, sessionId: localSessionId, replyToNonce: challengeNonce, sequence: 0, facePresent: true }), null);
  assert.equal(createFacePresenceWireMessage({ callId, sessionId: localSessionId, replyToNonce: challengeNonce, sequence: 2, facePresent: 'yes' }), null);
});

test('fresh challenge messages bind each report to the current call, peer, and receiver nonce', () => {
  const challenge = createFacePresenceChallengeMessage({ callId, sessionId: localSessionId, challengeNonce: challengeNonce });
  assert.deepEqual(challenge, { version: 1, kind: 'CHALLENGE', callId, sessionId: localSessionId, challengeNonce });
  assert.equal(createFacePresenceChallengeMessage({ callId, sessionId: localSessionId, challengeNonce: 'short' }), null);
  const context = {
    message: challenge,
    transport: { connected: true, sourceIdentity: remoteIdentity, sourceParticipantSid: remoteSid },
    expectedCallId: callId,
    expectedRemoteIdentity: remoteIdentity,
    expectedRemoteParticipantSid: remoteSid,
  };
  assert.deepEqual(acceptFacePresenceChallenge(context), { sessionId: localSessionId, challengeNonce });
  assert.equal(acceptFacePresenceChallenge({ ...context, message: { ...challenge, callId: 'another-call-123' } }), null);
  assert.equal(acceptFacePresenceChallenge({ ...context, transport: { ...context.transport, sourceParticipantSid: 'PA_old-session-123' } }), null);
  assert.equal(acceptFacePresenceChallenge({ ...context, transport: { ...context.transport, connected: false } }), null);
});

test('remote signal acceptance binds sender to authenticated current peer and rejects replay or old session', () => {
  const message = createFacePresenceWireMessage({ callId, sessionId: remoteSessionId, replyToNonce: challengeNonce, sequence: 4, facePresent: true });
  const context = {
    message,
    transport: { connected: true, sourceIdentity: remoteIdentity, sourceParticipantSid: remoteSid },
    expectedCallId: callId,
    expectedRemoteIdentity: remoteIdentity,
    expectedRemoteParticipantSid: remoteSid,
    expectedReplyNonce: challengeNonce,
    previous: acceptedRemote({ sequence: 3 }),
    receivedAtMs: now,
  };
  assert.deepEqual(acceptRemoteFacePresence(context), {
    callId, sessionId: remoteSessionId, replyToNonce: challengeNonce, sequence: 4, facePresent: true, receivedAtMs: now,
    sourceIdentity: remoteIdentity, sourceParticipantSid: remoteSid,
  });
  assert.equal(acceptRemoteFacePresence({ ...context, message: { ...message, sequence: 3 } }), null);
  assert.equal(acceptRemoteFacePresence({ ...context, message: { ...message, sessionId: 'old-session-123', sequence: 5 } }), null);
  assert.equal(acceptRemoteFacePresence({ ...context, transport: { ...context.transport, sourceIdentity: 'other-peer-123' } }), null);
  assert.equal(acceptRemoteFacePresence({ ...context, transport: { ...context.transport, sourceParticipantSid: 'PA_old-session-123' } }), null);
  assert.equal(acceptRemoteFacePresence({ ...context, message: { ...message, callId: 'another-call-123' } }), null);
  assert.equal(acceptRemoteFacePresence({ ...context, message: { ...message, replyToNonce: 'old-challenge-nonce-123' } }), null);
  assert.equal(acceptRemoteFacePresence({ ...context, transport: { ...context.transport, connected: false } }), null);
});
