import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/ProfileSettingsScreens.tsx", import.meta.url), "utf8");
const spin = readFileSync(new URL("../src/SpinWinScreen.tsx", import.meta.url), "utf8");
const flow = readFileSync(new URL("../../../.maestro/flows/signed-in-home-profile-spin.yaml", import.meta.url), "utf8");
const primerFlow = readFileSync(new URL("../../../.maestro/flows/first-run-permission-primer.yaml", import.meta.url), "utf8");
const primer = readFileSync(new URL("../src/PermissionPrimer.tsx", import.meta.url), "utf8");

test("native signed-in UI flow selectors are exposed by the actual screens", () => {
  for (const selector of ["home-screen", "home-profile-navigation", "home-spin-navigation", "profile-screen", "profile-location-settings", "profile-back-navigation"]) {
    assert.ok(app.includes(`testID="${selector}"`) || app.includes(`testID={\`${selector}`), `App.tsx must expose ${selector}`);
    assert.ok(flow.includes(`id: ${selector}`), `Maestro flow must exercise ${selector}`);
  }
  for (const selector of ["profile-location-settings-screen", "profile-location-controls", "profile-location-detect", "profile-location-sharing", "profile-location-manual-entry", "profile-settings-back-navigation"]) {
    assert.ok(settings.includes(`testID="${selector}"`) || settings.includes(`testID={view === "location" ? "${selector}"`), `Profile settings must expose ${selector}`);
    assert.ok(flow.includes(`id: ${selector}`), `Maestro flow must exercise ${selector}`);
  }
  assert.match(spin, /testID="spin-win-screen"/);
  assert.match(flow, /id: spin-win-screen/);
  assert.match(flow, /assertNotVisible: "Set your location \(optional\)"/);
  assert.match(flow, /assertNotVisible: "Test Spins"/);
});

test("signed-in flow preserves app state and contains no login, OTP, or destructive reset", () => {
  assert.match(flow, /clearState: false/);
  assert.doesNotMatch(flow, /clearState:\s*true|clearKeychain:\s*true|OTP|password|phone number|reset/i);
});

test("first-run flow offers independent permission choices and a non-blocking skip", () => {
  for (const selector of ["permission-primer-screen", "permission-primer-continue", "permission-primer-skip"]) {
    assert.ok(primer.includes(`testID="${selector}"`), `Permission primer must expose ${selector}`);
  }
  assert.ok(primer.includes("testID={`permission-primer-${choice}`}"), "Permission primer must expose one stable selector per permission kind");
  assert.match(primerFlow, /clearState: false/);
  assert.match(primerFlow, /id: permission-primer-skip/);
  assert.match(primerFlow, /id: permission-primer-location/);
  assert.match(primerFlow, /id: permission-primer-microphone/);
  assert.match(primerFlow, /id: permission-primer-camera/);
  assert.match(primerFlow, /assertNotVisible:[\s\S]*id: permission-primer-screen/);
});
