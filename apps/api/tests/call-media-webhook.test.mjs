import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { AccessToken, WebhookReceiver } from "livekit-server-sdk";
import { applyProviderPresenceEvent, classifyCallMediaWebhook, summarizeCallMediaStatus } from "../src/call-media-webhook.ts";

const call = {
  id: "69cde4dc-bb72-4e9f-81aa-e73c30cb4532",
  provider: "LIVEKIT_LOCAL",
  status: "ACTIVE",
  mode: "VIDEO",
  initiatorId: "ad4d0b2b-1a98-4b45-8d76-2ded2e8676ec",
  receiverId: "3c83c431-c012-4ff4-9d3c-174445e8e46a",
};

test("signed provider event classification is limited to the exact active room and call participants", () => {
  const event = {
    id: "synthetic-event-1",
    createdAt: 1_800_000_000n,
    event: "participant_joined",
    room: { name: call.id },
    participant: { identity: call.initiatorId },
  };
  assert.deepEqual(classifyCallMediaWebhook(event, call, [1, 2]), {
    kind: "PRESENCE",
    userId: call.initiatorId,
    present: true,
    eventAt: 1_800_000_000n,
  });
  assert.equal(classifyCallMediaWebhook({ ...event, room: { name: "other-room" } }, call, [1, 2]), null);
  assert.equal(classifyCallMediaWebhook({ ...event, participant: { identity: "unrelated-user" } }, call, [1, 2]), null);
  assert.equal(classifyCallMediaWebhook(event, { ...call, provider: "LOCAL_SIMULATION" }, [1, 2]), null);
  assert.deepEqual(classifyCallMediaWebhook(event, { ...call, status: "ENDED" }, [1, 2]), { kind: "IGNORED" });
});

test("track publication remains observation only and validates call mode source", () => {
  const base = {
    id: "synthetic-track-event",
    createdAt: 1_800_000_000n,
    event: "track_published",
    room: { name: call.id },
    participant: { identity: call.receiverId },
  };
  assert.deepEqual(classifyCallMediaWebhook({ ...base, track: { source: 1 } }, call, [1, 2]), { kind: "TRACK_EVENT_ONLY" });
  assert.equal(classifyCallMediaWebhook({ ...base, track: { source: 4 } }, call, [1, 2]), null);
  assert.equal(classifyCallMediaWebhook({ ...base, track: { source: 1 } }, { ...call, mode: "AUDIO" }, [2]), null);
});

test("room-finished clears presence while late ended-call participant events are ignored", () => {
  const event = { id: "synthetic-room-finished", createdAt: 1_800_000_001n, event: "room_finished", room: { name: call.id } };
  assert.deepEqual(classifyCallMediaWebhook(event, call, [1, 2]), { kind: "ROOM_FINISHED", eventAt: 1_800_000_001n });
  const late = { id: "synthetic-late-left", createdAt: 1_800_000_002n, event: "participant_left", room: { name: call.id }, participant: { identity: call.receiverId } };
  assert.deepEqual(classifyCallMediaWebhook(late, { ...call, status: "ENDED" }, [1, 2]), { kind: "IGNORED" });
});

test("presence ordering ignores older replays and makes same-second contradictions unknown", () => {
  const joined = applyProviderPresenceEvent({ present: null, eventAt: null }, 100n, true);
  assert.deepEqual(joined, { present: true, eventAt: 100n });
  assert.deepEqual(applyProviderPresenceEvent(joined, 99n, false), joined);
  assert.deepEqual(applyProviderPresenceEvent(joined, 100n, true), joined);
  const ambiguous = applyProviderPresenceEvent(joined, 100n, false);
  assert.deepEqual(ambiguous, { present: null, eventAt: 100n });
  assert.deepEqual(applyProviderPresenceEvent(ambiguous, 100n, true), ambiguous);
  assert.deepEqual(applyProviderPresenceEvent(ambiguous, 101n, false), { present: false, eventAt: 101n });
});

test("signaling and provider presence never imply delivered media or enable billing", () => {
  const base = { status: "ACTIVE", provider: "LIVEKIT_LOCAL", receiverId: call.receiverId };
  assert.deepEqual(summarizeCallMediaStatus({ ...base, initiatorProviderPresent: true, receiverProviderPresent: true }), {
    signalingActive: true,
    providerParticipants: "BOTH",
    mediaDelivery: "UNVERIFIED",
    billingEnabled: false,
  });
  assert.equal(summarizeCallMediaStatus({ ...base, initiatorProviderPresent: true, receiverProviderPresent: null }).providerParticipants, "UNKNOWN");
  assert.equal(summarizeCallMediaStatus({ ...base, initiatorProviderPresent: true, receiverProviderPresent: false }).providerParticipants, "PARTIAL");
  assert.equal(summarizeCallMediaStatus({ status: "ENDED", provider: "LIVEKIT_LOCAL", receiverId: call.receiverId, initiatorProviderPresent: true, receiverProviderPresent: true }).providerParticipants, "UNAVAILABLE");
});

test("the pinned LiveKit receiver verifies signed synthetic event bodies and rejects tampering", async () => {
  const key = "synthetic_test_key";
  const secret = "synthetic_test_secret_only";
  const body = JSON.stringify({
    id: "synthetic-signed-event",
    event: "participant_joined",
    createdAt: "1800000000",
    room: { name: call.id },
    participant: { identity: call.initiatorId },
  });
  const token = new AccessToken(key, secret);
  token.sha256 = createHash("sha256").update(body).digest("base64");
  const authorization = await token.toJwt();
  const receiver = new WebhookReceiver(key, secret);
  const event = await receiver.receive(body, authorization);
  assert.equal(event.id, "synthetic-signed-event");
  assert.equal(event.room?.name, call.id);
  assert.deepEqual(classifyCallMediaWebhook(event, call, [1, 2]), {
    kind: "PRESENCE",
    userId: call.initiatorId,
    present: true,
    eventAt: 1_800_000_000n,
  });
  await assert.rejects(receiver.receive(`${body} `, authorization));
  await assert.rejects(new WebhookReceiver(key, "wrong_synthetic_secret").receive(body, authorization));
});
