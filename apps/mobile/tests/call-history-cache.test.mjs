import assert from "node:assert/strict";
import test from "node:test";
import { CALL_HISTORY_CACHE_LIMIT, fromCachedCallHistoryRows, toCachedCallHistoryRows } from "../src/call-history-cache-model.ts";

function row(id, createdAt, extras = {}) {
  return { id, createdAt, direction: "OUTGOING", mode: "VIDEO", status: "ENDED", startedAt: createdAt, endedAt: createdAt, connectedDurationSeconds: 125, provider: "AGORA", interactionAllowed: true,
    participant: { id: "p1", nickname: "A User", avatarUrl: "https://private/photo", age: 29, presence: "AVAILABLE", online: true, bio: "private", languages: [], locationName: "private", interests: ["private"], callAvailability: "AVAILABLE", gender: "FEMALE", audioCallsEnabled: true, videoCallsEnabled: true }, ...extras };
}

test("offline cache retains recent call facts but omits private profile and availability data", () => {
  const cached = toCachedCallHistoryRows([row("a", "2025-01-01T10:00:00.000Z")]);
  assert.equal(cached[0].connectedDurationSeconds, 125);
  assert.equal(cached[0].participantNickname, "A User");
  assert.equal("avatarUrl" in cached[0], false);
  const restored = fromCachedCallHistoryRows(cached)[0];
  assert.equal(restored.provider, "AGORA");
  assert.equal(restored.interactionAllowed, false);
  assert.equal(restored.participant.presence, "OFFLINE");
  assert.equal(restored.participant.online, false);
  assert.equal(restored.participant.avatarUrl, null);
  assert.equal(restored.participant.audioCallsEnabled, false);
  assert.equal(restored.participant.videoCallsEnabled, false);
});

test("cache is newest-first, deduplicated by the parent response, and capped to 30 rows", () => {
  const items = Array.from({ length: CALL_HISTORY_CACHE_LIMIT + 4 }, (_, index) => row(String(index), new Date(2025, 0, 1, 0, index).toISOString()));
  const cached = toCachedCallHistoryRows(items);
  assert.equal(cached.length, CALL_HISTORY_CACHE_LIMIT);
  assert.equal(cached[0].id, "33");
  assert.equal(cached.at(-1).id, "4");
});

test("malformed cached rows are discarded and actual status/duration are not fabricated", () => {
  const restored = fromCachedCallHistoryRows([
    { id: "bad", createdAt: "bad" },
    { id: "ok", createdAt: "2025-01-01T00:00:00Z", direction: "INCOMING", mode: "AUDIO", status: "MISSED", startedAt: null, endedAt: null, connectedDurationSeconds: null, provider: "LOCAL_SIMULATION", participantId: null, participantNickname: null },
  ]);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].status, "MISSED");
  assert.equal(restored[0].connectedDurationSeconds, null);
});
