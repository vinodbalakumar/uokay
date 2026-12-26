import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canStartProfileCall, connectColumnCount, profileMetadataLineCount, profileMetadataSlotHeight, connectProfileLocation, cardLocationPresentation, publicLocationPresentation, connectProfilePhotoSize, connectProfileStatus, prioritizeAvailableProfiles } from "../src/connect-profile-state.ts";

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

describe("Equal profile metadata slots", () => {
  it("uses one compact line by default and reserves two lines for larger accessibility text", () => {
    assert.equal(profileMetadataLineCount(1), 1);
    assert.equal(profileMetadataLineCount(1.2), 1);
    assert.equal(profileMetadataLineCount(1.3), 2);
    assert.equal(profileMetadataLineCount(2), 2);
    assert.equal(profileMetadataSlotHeight(16, profileMetadataLineCount(1), 1), 16);
    assert.equal(profileMetadataSlotHeight(16, profileMetadataLineCount(1.3), 1.3), 42);
  });

  it("reserves identical geometry independent of a shared location or other metadata and grows with accessibility font scale", () => {
    assert.equal(profileMetadataSlotHeight(17, 2, 1), 34);
    assert.equal(profileMetadataSlotHeight(17, 2, 2), 68);
    assert.equal(profileMetadataSlotHeight(15, 2, 1.3), 39);
    assert.equal(profileMetadataSlotHeight(12, 2, 1, 17), 41);
    assert.equal(profileMetadataSlotHeight(12, 2, 2, 17), 65);
    assert.equal(profileMetadataSlotHeight(15, 1, 0.85), 15);
    assert.equal(profileMetadataSlotHeight(15, 1, Number.NaN), 15);
  });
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
    assert.deepEqual(connectProfilePhotoSize(320, 740), { width: 81, height: 128 });
    assert.deepEqual(connectProfilePhotoSize(390, 844), { width: 100, height: 137 });
    assert.deepEqual(connectProfilePhotoSize(768, 1024), { width: 101, height: 138 });
    assert.deepEqual(connectProfilePhotoSize(1024, 768), { width: 108, height: 148 });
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


describe("Public location display", () => {
  it("omits all absent, invalid, sentinel, coordinate, unshared and malformed labels", () => {
    for (const label of [undefined, null, "", "   ", "Unknown", "UNKNOWN LOCATION", "N/A", "NA", "None", "null", "undefined", "Location not shared", "Unavailable", "no location", "Approx.", "Estimated country:", "Approximate location: Unknown", "Approx. null, United States", "0, 0", "33.448, -112.074", "https://example.test", "hello@example.test", "—", "A\nB"]) {
      assert.equal(publicLocationPresentation(true, label), null, String(label));
    }
    assert.equal(publicLocationPresentation(false, "Seattle"), null);
    assert.equal(publicLocationPresentation(undefined, "Seattle"), null);
  });
  it("keeps only the genuine compact city or country while preserving approximate precision and full accessible detail", () => {
    for (const [input, text, detail] of [
      ["Estimated country: United States", "≈ United States", "Approximate location: United States"],
      ["Approx. San Francisco, California, United States", "≈ San Francisco", "Approximate location: San Francisco, California, United States"],
      ["Approximate location: San Francisco", "≈ San Francisco", "Approximate location: San Francisco"],
      ["Estimated country (device region): India", "≈ India", "Approximate location: India"],
      ["  Hyderabad, Telangana, India  ", "Hyderabad", "Hyderabad, Telangana, India"],
      ["Hyderabad, Hyderabad, India", "Hyderabad", "Hyderabad, India"],
      ["São Paulo", "São Paulo", "São Paulo"],
      ["హైదరాబాద్", "హైదరాబాద్", "హైదరాబాద్"],
    ]) {
      const result = publicLocationPresentation(true, input);
      assert.deepEqual(result, {text, accessibilityLabel:detail});
      assert.doesNotMatch(result.text, /Estimated|Approximate|Approx\./i);
    }
    assert.deepEqual(publicLocationPresentation(true, "Approx. San Francisco, California, United States", false), {
      text: "≈ San Francisco, California, United States",
      accessibilityLabel: "Approximate location: San Francisco, California, United States",
    });
  });
});

it("card location keeps full accessibility disclosure and no second glyph",()=>{
 assert.deepEqual(cardLocationPresentation(true,"Approx. Phoenix, Arizona, United States"),{text:"Phoenix",approximate:true,accessibilityLabel:"Approximate location: Phoenix, Arizona, United States"});
 assert.deepEqual(cardLocationPresentation(true,"Approx. San Francisco, California, United States"),{text:"San Francisco",approximate:true,accessibilityLabel:"Approximate location: San Francisco, California, United States"});
 assert.deepEqual(cardLocationPresentation(true,"Approx. హైదరాబాద్, Telangana, India"),{text:"హైదరాబాద్",approximate:true,accessibilityLabel:"Approximate location: హైదరాబాద్, Telangana, India"});
 assert.equal(cardLocationPresentation(false,"Phoenix"),null);
 assert.equal(cardLocationPresentation(true,"undefined"),null);
});
