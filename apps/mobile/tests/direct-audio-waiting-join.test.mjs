import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DIRECT_AUDIO_WAITING_PROTOCOL } from "@uokay/contracts";
import {
  isDirectAudioWaitingCapability,
  randomMatchBody,
  readDirectAudioWaitingReadiness,
  waitingRoomJoinBody,
} from "../src/direct-audio-waiting-protocol.ts";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../App.tsx");
const waiting = read("../src/ConnectCallPreferencesSheet.tsx");
const selector = read("../src/RandomCallTypeSheet.tsx");
const api = read("../src/services/api.ts");

test("owner explicitly opts in only after the authenticated capability is ready, and the UI stays muted", () => {
  assert.match(waiting, /Keep incoming-call acceptance/);
  assert.match(waiting, /Allow direct audio joins/);
  assert.match(waiting, /Your microphone stays off while you wait/);
  assert.match(waiting, /getDirectAudioWaitingCapability\(target\)/);
  assert.match(waiting, /if\(directAudioJoin&&!await readDirectAudioWaitingReadiness/);
  assert.match(waiting, /joinCallWaitingRoom\(target,mode,directAudioJoin\)/);
  assert.doesNotMatch(waiting, /requestRecordingPermissions|getUserMedia/);
});

test("capability fails closed for old routes, unknown versions, not-ready and changing readiness", async () => {
  const ready = { protocol: DIRECT_AUDIO_WAITING_PROTOCOL, available: true };
  assert.equal(isDirectAudioWaitingCapability(ready), true);
  assert.equal(isDirectAudioWaitingCapability({ protocol: "UOKAY_DIRECT_AUDIO_WAITING_V0", available: true }), false);
  assert.equal(isDirectAudioWaitingCapability({ protocol: DIRECT_AUDIO_WAITING_PROTOCOL, available: false }), false);
  assert.equal(isDirectAudioWaitingCapability(null), false);
  assert.equal(await readDirectAudioWaitingReadiness(async () => { throw new Error("404"); }), false);
  let current = ready;
  assert.equal(await readDirectAudioWaitingReadiness(async () => current), true);
  current = { ...ready, available: false };
  assert.equal(await readDirectAudioWaitingReadiness(async () => current), false, "revoked or stale capability is not reused");
});

test("wire serialization omits false for old DTO compatibility and sends only the exact explicit protocol", () => {
  assert.deepEqual(waitingRoomJoinBody("AUDIO"), { mode: "AUDIO" });
  assert.deepEqual(waitingRoomJoinBody("VIDEO", false), { mode: "VIDEO" });
  assert.deepEqual(waitingRoomJoinBody("AUDIO", true), { mode: "AUDIO", directAudioJoin: true });
  assert.deepEqual(randomMatchBody({ mode: "AUDIO", languages: [], interests: [] }), { mode: "AUDIO", languages: [], interests: [] });
  assert.deepEqual(randomMatchBody({ mode: "AUDIO", languages: [], interests: [] }, true), {
    mode: "AUDIO", languages: [], interests: [], directAudioWaitingProtocol: DIRECT_AUDIO_WAITING_PROTOCOL,
  });
  assert.doesNotMatch(api, /JSON\.stringify\(\{ mode, directAudioJoin \}\)/);
});

test("the separate joiner action refreshes authenticated capability immediately before requesting the direct protocol", () => {
  assert.match(selector, /testID="random-call-join-audio-waiting"/);
  assert.match(selector, /Join Audio Waiting Room/);
  assert.match(selector, /directAudioWaitingAvailable&&choices\.some/);
  assert.match(app, /onJoinAudioWaitingRoom=\{\(\) => \{ setRandomSheetOpen\(false\); void match\("AUDIO",true\); \}\}/);
  assert.match(app, /if \(directAudioWaitingJoin\) \{[\s\S]*?readDirectAudioWaitingReadiness\(\(\) => getDirectAudioWaitingCapability\(session\)\)/);
  assert.match(api, /getDirectAudioWaitingCapability/);
  assert.match(api, /randomMatchBody\(preferences, directAudioWaitingJoin\)/);
});

test("ordinary audio/video calls retain ringing acceptance; confirmed waiting joins return through the accepted-call path", () => {
  assert.match(app, /onMatch=\{\(mode\) => \{ setRandomSheetOpen\(false\); void match\(mode\); \}\}/);
  assert.match(app, /const request = startMatch\(session, \{ mode, languages: session\.user\.languages, interests: session\.user\.interests \}, directAudioWaitingJoin\)/);
  assert.match(app, /callRef\.current = nextCall; setCallDirection\(nextCall\.direction \?\? "OUTGOING"\); setCall\(nextCall\); setScreen\("call"\)/);
  assert.match(app, /incomingRinging \? <>/);
  assert.match(app, /testID="call-accept"/);
  const server = read("../../api/src/calls.service.ts");
  assert.match(server, /receiverWaitingLeaseId: owner\.waitingCallLeaseId,[\s\S]*?status: CallStatus\.ACTIVE/);
  assert.match(server, /WAITING_AUDIO_LEASE_CONSUMED/);
});

test("direct Waiting Room call stays muted and exposes no invented affordable-time estimate", () => {
  assert.match(app, /initialMicrophoneMuted=\{waitingOriginCall\}/);
  assert.match(app, /Billing is disabled\. No UCoins are charged, so no remaining talk-time estimate is available\./);
});
