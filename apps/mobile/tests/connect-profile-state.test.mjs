import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canStartProfileCall, connectColumnCount, connectProfileLocation, connectProfilePhotoSize, connectProfileStatus, prioritizeAvailableProfiles } from "../src/connect-profile-state.ts";

const profile = (id, overrides = {}) => ({
  id,
  nickname: id,
  age: null,
  presence: "AVAILABLE",
  offlineSinceAt: null,
  avatarUrl: null,
  bio: null,
  languages: [],
  locationName: null,
  interests: [],
  online: true,
  callAvailability: null,
  gender: null,
  audioCallsEnabled: true,
  videoCallsEnabled: true,
  defaultAvatarId: null,
  defaultAvatar: null,
  ...overrides,
});

describe("Connect profile call affordances", () => {
  it("enables only the server-advertised call modes for an available user", () => {
    const audioOnly = profile("audio", { videoCallsEnabled: false });
    assert.equal(canStartProfileCall(audioOnly, "AUDIO"), true);
    assert.equal(canStartProfileCall(audioOnly, "VIDEO"), false);
  });

  it("keeps both call modes disabled for busy, offline, or unknown presence", () => {
    for (const candidate of [
      profile("busy", { presence: "BUSY", online: true }),
      profile("offline", { presence: "OFFLINE", online: false }),
      profile("unknown", { presence: "UNKNOWN", online: false }),
    ]) {
      assert.equal(canStartProfileCall(candidate, "AUDIO"), false);
      assert.equal(canStartProfileCall(candidate, "VIDEO"), false);
    }
  });

  it("prioritizes available people while preserving the API ranking in each group", () => {
    const profiles = [profile("offline-a", { online: false, presence: "OFFLINE" }), profile("available-a"), profile("available-b"), profile("busy", { presence: "BUSY" })];
    assert.deepEqual(prioritizeAvailableProfiles(profiles).map(item => item.id), ["available-a", "available-b", "offline-a", "busy"]);
  });

  it("uses one column on phones and two when tablet width is available", () => {
    assert.equal(connectColumnCount(390, 844), 1);
    assert.equal(connectColumnCount(844, 390), 1);
    assert.equal(connectColumnCount(768, 1024), 2);
    assert.equal(connectColumnCount(1024, 768), 2);
  });

  it("keeps profile portraits compact across phone and tablet card widths", () => {
    assert.deepEqual(connectProfilePhotoSize(320, 740), { width: 95, height: 124 });
    assert.deepEqual(connectProfilePhotoSize(390, 844), { width: 118, height: 153 });
    assert.deepEqual(connectProfilePhotoSize(768, 1024), { width: 119, height: 155 });
    assert.deepEqual(connectProfilePhotoSize(1024, 768), { width: 126, height: 164 });
  });

  it("shows a location only when the profile opted into sharing a non-empty value", () => {
    assert.equal(connectProfileLocation(true, "  Seattle  "), "Seattle");
    assert.equal(connectProfileLocation(false, "Seattle"), null);
    assert.equal(connectProfileLocation(true, "  "), null);
    assert.equal(connectProfileLocation(true, null), null);
  });

  it("shows authoritative compact status text without client countdowns", () => {
    assert.equal(connectProfileStatus(profile("available")), "Online");
    assert.equal(connectProfileStatus(profile("busy", { presence: "BUSY" })), "Busy");
    assert.equal(connectProfileStatus(profile("estimated", { presence: "BUSY", busyCallEstimate: { lowerMinutes: 5, upperMinutes: 10, approximate: true, variable: true } })), "Busy · about 5–10 min");
    assert.equal(connectProfileStatus(profile("invalid", { presence: "BUSY", busyCallEstimate: { lowerMinutes: 5, upperMinutes: 5, approximate: true, variable: true } })), "Busy");
    assert.equal(connectProfileStatus(profile("offline", { presence: "OFFLINE", online: false })), "Offline");
    assert.equal(connectProfileStatus(profile("unknown", { presence: "UNKNOWN", online: false })), "Status unavailable");
  });
});
