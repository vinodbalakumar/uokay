import test from "node:test";
import assert from "node:assert/strict";
import { asOfflineProfiles } from "../src/discovery-fallback.ts";

const profile = (id, overrides = {}) => ({
  id,
  nickname: `Person ${id}`,
  avatarUrl: null,
  bio: null,
  languages: ["Hindi"],
  interests: [],
  online: true,
  callAvailability: "AUDIO",
  gender: "FEMALE",
  audioCallsEnabled: true,
  videoCallsEnabled: true,
  defaultAvatarId: null,
  defaultAvatar: null,
  ...overrides,
});

test("cached profiles are deduplicated and cannot falsely assert offline or call availability", () => {
  const source = [profile("a"), profile("a"), profile("b", { online: false, callAvailability: null })];
  const result = asOfflineProfiles(source);

  assert.deepEqual(result.map(({ id }) => id), ["a", "b"]);
  assert.ok(result.every((item) => item.online === false));
  assert.ok(result.every((item) => item.presence === "UNKNOWN"));
  assert.ok(result.every((item) => item.callAvailability === null));
  assert.ok(result.every((item) => item.audioCallsEnabled === false && item.videoCallsEnabled === false));
  assert.equal(source[0].audioCallsEnabled, true, "the input is not mutated");
});
