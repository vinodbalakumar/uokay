import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PROFILE_CHILD_ROUTES, PROFILE_ROUTE_BY_ACTION, routeForProfileAction } from "../src/profile-navigation.ts";

test("each profile dashboard action has its own destination", () => {
  assert.deepEqual(PROFILE_ROUTE_BY_ACTION, {
    editProfile: "edit-profile",
    profilePhoto: "photo",
    chooseAvatar: "avatar-selection",
    demoWallet: "wallet",
    creatorHost: "host",
    gender: "gender-settings",
    showMe: "discovery-settings",
    languages: "language-settings",
    location: "location-settings",
    interests: "interest-settings",
    callAvailability: "call-settings",
    privacySafety: "privacy",
    accountSettings: "settings",
  });
  for (const [action, route] of Object.entries(PROFILE_ROUTE_BY_ACTION)) {
    assert.equal(routeForProfileAction(action), route);
  }
  assert.equal(PROFILE_CHILD_ROUTES.includes("onboarding"), false);
});

test("the profile dashboard no longer sends preference buttons into onboarding", () => {
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(app, /manageProfileSettings|setScreen\("onboarding"\).*ProfileNavigationRow/);
  for (const action of Object.keys(PROFILE_ROUTE_BY_ACTION)) {
    assert.match(app, new RegExp(`openProfileRoute\\("${action}"\\)`), `missing app integration for ${action}`);
  }
  assert.match(app, /"gender-settings": profileSettingsPage/);
  assert.match(app, /"language-settings": profileSettingsPage/);
  assert.match(app, /"location-settings": profileSettingsPage/);
  assert.match(app, /"interest-settings": profileSettingsPage/);
  assert.match(app, /"call-settings": profileSettingsPage/);
  assert.match(app, /accessibilityLabel="Go back" onPress=\{goBackFromProfile\}/);
  assert.match(app, /if \(screen === "profile"\) goBackFromProfile\(\)/);
});
