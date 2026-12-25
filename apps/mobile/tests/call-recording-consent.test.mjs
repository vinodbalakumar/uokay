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

test("inactive recording has no static call-screen card while consent and readiness protections remain", () => {
  const app = source("../App.tsx");
  const control = source("../src/CallRecordingConsentControl.tsx");
  const api = source("../src/services/api.ts");
  assert.doesNotMatch(app, /CallRecordingStatusNotice/);
  assert.doesNotMatch(control, /RECORDING OFF/);
  assert.match(control, /No call is recorded from microphone permission alone/);
  assert.match(api, /recording-readiness/);
});
test("LiveKit call recording is an explicit inline action only when server permits, no legacy or fake badge", () => {
  const native = source("../src/LiveMediaCall.native.tsx");
  const inline = source("../src/CallRecordingInlineStatus.tsx");
  const api = source("../src/services/api.ts");
  assert.match(native, /CallRecordingInlineStatus session=\{session\} callId=\{callId\}/);
  assert.match(inline, /if \(!status\?\.ready\) return null/);
  assert.match(inline, /status\.canOffer === true/);
  assert.match(inline, /onPress=\{\(\) => void accept\(\)\}/);
  assert.match(inline, /Allow audio recording for this call/);
  assert.match(inline, /You can continue this call without recording/);
  assert.match(inline, /Recording status unconfirmed/);
  assert.match(api, /accepted: true, indicatorAcknowledged: true/);
  assert.match(inline, /Withdraw recording consent/);
});
