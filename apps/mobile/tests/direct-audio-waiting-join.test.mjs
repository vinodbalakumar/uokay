import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../App.tsx");
const waiting = read("../src/ConnectCallPreferencesSheet.tsx");
const selector = read("../src/RandomCallTypeSheet.tsx");
const api = read("../src/services/api.ts");

test("waiting owner gives separate direct-audio consent and remains muted while waiting", () => {
  assert.match(waiting, /Keep incoming-call acceptance/);
  assert.match(waiting, /Allow direct audio joins/);
  assert.match(waiting, /Your microphone stays off while you wait/);
  assert.match(waiting, /joinCallWaitingRoom\(target,mode,directAudioJoin\)/);
  assert.doesNotMatch(waiting, /requestRecordingPermissions|getUserMedia/);
});

test("joiner has a separate explicit Join Audio Waiting Room action and protocol", () => {
  assert.match(selector, /testID="random-call-join-audio-waiting"/);
  assert.match(selector, /Join Audio Waiting Room/);
  assert.match(selector, /directAudioWaitingAvailable&&choices\.some/);
  assert.match(app, /onJoinAudioWaitingRoom=\{\(\) => \{ setRandomSheetOpen\(false\); void match\("AUDIO",true\); \}\}/);
  assert.match(app, /capability\.protocol===DIRECT_AUDIO_WAITING_PROTOCOL&&capability\.available/);
  assert.match(api, /getDirectAudioWaitingCapability/);
  assert.match(api, /directAudioWaitingProtocol: DIRECT_AUDIO_WAITING_PROTOCOL/);
});

test("ordinary audio/video calls keep the legacy match path and ringing acceptance", () => {
  assert.match(app, /onMatch=\{\(mode\) => \{ setRandomSheetOpen\(false\); void match\(mode\); \}\}/);
  assert.match(app, /const request = startMatch\(session, \{ mode, languages: session\.user\.languages, interests: session\.user\.interests \}, directAudioWaitingJoin\)/);
  assert.match(app, /incomingRinging \? <>/);
  assert.match(app, /testID="call-accept"/);
});

test("direct waiting call UI is marked muted and does not show a fabricated affordable-time estimate", () => {
  assert.match(app, /initialMicrophoneMuted=\{waitingOriginCall\}/);
  assert.match(app, /Billing is disabled\. No UCoins are charged, so no remaining talk-time estimate is available\./);
});
