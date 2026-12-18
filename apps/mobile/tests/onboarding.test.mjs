import test from "node:test";
import assert from "node:assert/strict";
import { initialNickname, needsProfileOnboarding } from "../src/onboarding.ts";

test("the database placeholder is presented as an empty nickname field", () => {
  assert.equal(initialNickname("New member"), "");
  assert.equal(initialNickname("  NEW MEMBER  "), "");
  assert.equal(initialNickname("Sweety"), "Sweety");
  assert.equal(initialNickname(null), "");
});

test("routes a restored default profile through onboarding", () => {
  assert.equal(needsProfileOnboarding({ nickname: "New member" }), true);
  assert.equal(needsProfileOnboarding({ nickname: "  new MEMBER " }), true);
});

test("does not route a complete profile through onboarding again", () => {
  assert.equal(needsProfileOnboarding({
    fullName: "Asha Rao",
    nickname: "Asha",
    dateOfBirth: "1990-03-15",
    gender: "FEMALE",
    discoveryPreference: "MEN",
    onboardingCompleted: false,
    bio: "I enjoy music and long conversations.",
    languages: ["English"],
    interests: ["Music", "Travel", "Movies"],
  }), false);
});

test("a persisted completion flag keeps onboarding closed after sign-out and sign-in", () => {
  assert.equal(needsProfileOnboarding({ nickname: "Asha", onboardingCompleted: true }), false);
});
