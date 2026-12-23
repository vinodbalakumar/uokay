import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/ProfileSettingsScreens.tsx", import.meta.url), "utf8");

test("Home omits the optional location prompt while Profile Settings keeps location controls", () => {
  assert.doesNotMatch(app, /Set your location \(optional\)/);
  assert.match(app, /<ProfileNavigationRow testID="profile-location-settings" icon="location-outline" label="Location"/);
  assert.match(app, /onPress=\{\(\) => openProfileRoute\("location"\)\}/);
  assert.match(settings, /Show location on my profile/);
  assert.match(settings, /Manual public city or region/);
  assert.match(settings, /Automatic detection is off/);
});
