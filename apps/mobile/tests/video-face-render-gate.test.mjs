import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import test from "node:test";
import {deriveDecodedFaceRenderGate, faceGateEnabled, faceObservationKey, MAX_FRAME_SAMPLE_AGE_MS} from "../src/video-face-render-gate.ts";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
const require = createRequire(import.meta.url);
const plugin = require("../plugins/with-call-face-presence.js");
const fresh = { facePresent: true, ageMs: 10 };
const both = { local: fresh, remote: fresh };
const state = { enabled: true, eligible: true, matchingGeneration: true, pair: both };

test("opt-in gate keeps normal builds unchanged and otherwise closes for absent/stale either face", () => {
  assert.equal(faceGateEnabled(undefined), false);
  assert.equal(faceGateEnabled("true"), false);
  assert.equal(faceGateEnabled("1"), true);
  assert.equal(deriveDecodedFaceRenderGate({ enabled: false, eligible: false, matchingGeneration: false, pair: null }), true);
  assert.equal(deriveDecodedFaceRenderGate(state), true);
  for (const sample of [null, {}, { facePresent: false, ageMs: 0 }, { facePresent: true, ageMs: -1 }, { facePresent: true, ageMs: NaN }, { facePresent: true, ageMs: Infinity }, { facePresent: true, ageMs: MAX_FRAME_SAMPLE_AGE_MS + 1 }]) {
    assert.equal(deriveDecodedFaceRenderGate({...state, pair:{local: sample, remote:fresh}}), false);
    assert.equal(deriveDecodedFaceRenderGate({...state, pair:{local:fresh, remote:sample}}), false);
  }
  assert.equal(deriveDecodedFaceRenderGate({...state, eligible:false}), false);
  assert.equal(deriveDecodedFaceRenderGate({...state, matchingGeneration:false}), false);
});

test("observation identity binds current call, actual local/remote tracks and authenticated peer SID", () => {
  const input = {callId:"call", localTrackId:"local", remoteTrackId:"remote", remotePcId:1, remoteParticipantSid:"peer", eligible:true};
  const key = faceObservationKey(input);
  assert.ok(key);
  for (const change of [{callId:"another"}, {remoteTrackId:"replacement"}, {remoteParticipantSid:"rejoined"}, {remotePcId:2}])
    assert.notEqual(faceObservationKey({...input,...change}), key);
  for (const change of [{eligible:false}, {localTrackId:null}, {remoteTrackId:null}, {remotePcId:null}, {remotePcId:-1}, {remotePcId:NaN}, {remotePcId:1.5}, {remoteParticipantSid:null}, {remoteTrackId:"local"}])
    assert.equal(faceObservationKey({...input,...change}), null);
});

test("actual native renderer/sink hooks observe existing track frames, bounded and ephemeral", () => {
  const android = source("../plugins/call-face-presence/UOkayFacePresencePackage.java");
  const ios = source("../plugins/call-face-presence/UOkayFacePresence.m");
  assert.match(android,/webRtc\.getTrack\(-1, localId\)/);
  assert.match(android,/webRtc\.getTrack\(\(int\) remotePcId, remoteId\)/);
  assert.match(android,/localTrack\.addSink\(local\); remoteTrack\.addSink\(remote\)/);
  assert.match(android,/new FaceDetector\(width, height, faces\.length\)\.findFaces/);
  assert.match(android,/frame\.retain\(\)/);
  assert.match(android,/frame\.release\(\)/);
  assert.match(android,/onHostPause\(\) \{ stopAll\(\); \}/);
  assert.match(ios,/webRtc\.localTracks\[localId\]/);
  assert.match(ios,/webRtc\.peerConnections\[remotePcId\]\.remoteTracks\[remoteId\]/);
  assert.match(ios,/\[pair\.localTrack addRenderer:pair\.local\]/);
  assert.match(ios,/\[pair\.remoteTrack addRenderer:pair\.remote\]/);
  assert.match(ios,/VNDetectFaceRectanglesRequest/);
  assert.match(ios,/UIApplicationWillResignActiveNotification/);
  assert.match(ios,/\[_remoteTrack removeRenderer:_remote\]/);
  for (const file of [android, ios]) {
    assert.doesNotMatch(file,/MediaRecorder|AVCaptureSession|FileOutputStream|UIImageWriteToSavedPhotosAlbum|publishData|_setVideoEffect/);
    assert.match(file,/facePresent/);
    assert.match(file,/ageMs/);
  }
});

test("CNG plugin is disabled by default; Android package insertion is idempotent", () => {
  const initial = {name:"UOkay"};
  const prior = process.env.EXPO_PUBLIC_UOKAY_FACE_GATE;
  delete process.env.EXPO_PUBLIC_UOKAY_FACE_GATE;
  try { assert.equal(plugin(initial), initial); } finally {
    if (prior === undefined) delete process.env.EXPO_PUBLIC_UOKAY_FACE_GATE;
    else process.env.EXPO_PUBLIC_UOKAY_FACE_GATE = prior;
  }
  const template = "PackageList(this).packages.apply {\n}";
  const added = plugin.addAndroidPackage(template);
  assert.match(added,/UOkayFacePresencePackage/);
  assert.equal(plugin.addAndroidPackage(added),added);
  assert.ok(JSON.parse(source("../app.json")).expo.plugins.includes("./plugins/with-call-face-presence"));
});

test("screen gate unmounts remote view, leaves audio and native remote track subscription alone", () => {
  const room = source("../src/LiveMediaCall.native.tsx");
  const hook = source("../src/use-video-face-render-gate.ts");
  assert.match(room,/room\.remoteParticipants\.size === 1 && isCameraEnabled/);
  assert.match(room,/remoteCamera && faceGate\.open \? <VideoTrack/);
  assert.match(room,/Show both faces to see video\. Audio continues\./);
  assert.match(room,/publication\.setEnabled\(cameraForeground && surfaceVisible\)/);
  assert.doesNotMatch(hook,/publishData|setMicrophoneEnabled|disconnect\(\)|_setVideoEffect/);
  assert.match(hook,/versionRef\.current\.epoch \+ 1/);
  assert.match(hook,/setActivation\(value => value \+ 1\)/);
  assert.match(hook,/performance\.now\(\)/);
  assert.match(hook,/module\.stop\(generation\)/);
  assert.match(hook,/if \(!active \|\| keyRef\.current !== key\) return/);
});
