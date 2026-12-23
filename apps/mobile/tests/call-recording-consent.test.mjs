import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("onboarding presents a separate optional recording consent control", () => {
  const onboarding = source("../src/OnboardingFlow.tsx");
  const control = source("../src/CallRecordingConsentControl.tsx");
  assert.match(onboarding, /CallRecordingConsentControl session=\{session\} context="onboarding"/);
  assert.match(control, /Optional audio recording consent/);
  assert.match(control, /separate from Terms and microphone access/);
  assert.match(control, /No call is recorded from microphone permission alone/);
});

test("Settings exposes the same immediate revocation control", () => {
  const settings = source("../src/ProfileSettingsScreens.tsx");
  const api = source("../src/services/api.ts");
  assert.match(settings, /CallRecordingConsentControl session=\{session\} context="settings"/);
  assert.match(api, /method: "DELETE"/);
  assert.match(api, /revokeCallRecordingConsent/);
});

test("active calls show a fail-closed recording-off readiness notice", () => {
  const app = source("../App.tsx");
  const control = source("../src/CallRecordingConsentControl.tsx");
  const api = source("../src/services/api.ts");
  assert.match(app, /call\.status === "ACTIVE" && session \? <CallRecordingStatusNotice/);
  assert.match(control, /RECORDING OFF/);
  assert.match(control, /No recording is taking place/);
  assert.match(control, /Readiness could not be confirmed, so recording stays off/);
  assert.match(api, /recording-readiness/);
});
