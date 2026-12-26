import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const require = createRequire(import.meta.url);
const plugin = require("../plugins/with-call-background-audio.js");
const service = read("../plugins/call-background-audio/CallBackgroundAudioService.kt");
const module = read("../plugins/call-background-audio/CallBackgroundAudioPackage.kt");
const native = read("../src/call-background-audio.native.ts");
const config = JSON.parse(read("../app.json")).expo;

test("CNG registers an idempotent private microphone/playback-only foreground service", () => {
  const manifest = { manifest: { application: [{ service: [{ $: { "android:name": ".Existing" } }] }] } };
  plugin.addManifest(manifest);
  plugin.addManifest(manifest);
  assert.deepEqual(manifest.manifest.application[0].service, [
    { $: { "android:name": ".Existing" } },
    { $: {
      "android:name": ".CallBackgroundAudioService",
      "android:exported": "false",
      "android:foregroundServiceType": "microphone|mediaPlayback",
      "android:stopWithTask": "true",
    } },
  ]);
  const template = "PackageList(this).packages.apply {\n}";
  const result = plugin.addPackage(template);
  assert.match(result, /add\(CallBackgroundAudioPackage\(\)\)/);
  assert.equal(plugin.addPackage(result), result);
  assert.throws(() => plugin.addPackage("unknown template"));
  assert.ok(config.plugins.includes("./plugins/with-call-background-audio"));
  assert.deepEqual(config.ios.infoPlist.UIBackgroundModes, ["audio"]);
  for (const permission of ["FOREGROUND_SERVICE", "FOREGROUND_SERVICE_MICROPHONE", "FOREGROUND_SERVICE_MEDIA_PLAYBACK", "POST_NOTIFICATIONS"]) {
    assert.ok(config.android.permissions.includes("android.permission." + permission));
  }
  assert.ok(!config.android.permissions.includes("android.permission.FOREGROUND_SERVICE_CAMERA"));
});

test("service confirms readiness after foreground promotion; no sticky restart or media capture", () => {
  assert.match(service, /setOngoing\(true\)/);
  assert.match(service, /setContentText\(if \(playbackOnly\) "Listening to a live room" else "Call in progress"\)/);
  assert.match(service, /FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK/);
  assert.match(service, /if \(playbackOnly\) ServiceInfo\.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK/);
  assert.match(service, /startForeground[\s\S]*onStartResult\?\.invoke\(session, true/);
  assert.match(service, /Stop listening/);
  assert.match(service, /return START_NOT_STICKY/);
  assert.match(service, /onTaskRemoved[\s\S]*stopSelf\(\)/);
  assert.match(service, /stopForeground\(STOP_FOREGROUND_REMOVE\)/);
  assert.doesNotMatch(service, /MediaRecorder|AudioRecord|CameraManager|START_STICKY\b/);
});

test("bridge refuses unsafe start, awaits native readiness, and releases only its own session", () => {
  assert.match(module, /context.lifecycleState != LifecycleState.RESUMED/);
  assert.match(module, /Manifest.permission.RECORD_AUDIO/);
  assert.match(module, /if \(!playbackOnly && context\.checkSelfPermission/);
  assert.match(module, /startRoomListener\(roomId: String, promise: Promise\)/);
  assert.match(module, /areNotificationsEnabled\(\)/);
  assert.match(module, /foreground-service-timeout/);
  assert.match(module, /if \(ownedSession != sessionId\) return/);
  assert.match(module, /override fun invalidate\(\)/);
  assert.match(module, /context.stopService/);
  assert.match(native, /native-module-unavailable/);
  assert.match(native, /await module.start\(callId\)/);
  assert.match(native, /stoppedId === callId/);
});

test("live room background listening is opt-in, playback-only, and scoped to joined listeners", () => {
  const room = read("../src/LiveMediaRoom.native.tsx");
  const radio = read("../src/RadioRoomDetail.tsx");
  const connect = read("../src/ConnectRoomDetail.tsx");
  assert.match(native, /await module\.startRoomListener\(roomId\)/);
  assert.match(native, /UOkayRoomBackgroundListenerStopped/);
  assert.match(room, /const \[backgroundListeningOptIn, setBackgroundListeningOptInState\] = useState\(false\)/);
  assert.match(room, /backgroundListeningContext === contextKey/);
  assert.match(room, /testID="room-background-listening-toggle"/);
  assert.match(room, /Playback only\. Your microphone and camera stay off/);
  assert.match(room, /state === "background" && !backgroundReady\.current/);
  assert.match(room, /getLiveRoomMediaToken\(session, roomId\)\.catch/);
  assert.match(room, /subscribeRoomListenerBackgroundAudioStopped\(roomId/);
  assert.match(room, /onDisconnected=\{\(\) => \{ if \(mounted\.current && audioReady\) fail/);
  assert.match(radio, /allowBackgroundListening=\{me\.role === "LISTENER" && !isHost\}/);
  assert.match(connect, /allowBackgroundListening=\{member\.role==="LISTENER"&&!host\}/);
});

test("active audio and video call audio persists through background only with confirmed exemption", () => {
  const room = read("../src/LiveMediaCall.native.tsx");
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  const callAction = app.slice(app.indexOf("const requestCallPermissions"), app.indexOf("const match ="));
  assert.match(callAction, /Notifications\.getPermissionsAsync/);
  assert.match(callAction, /shouldRequestContextualPermission\(currentNotification, true,/);
  assert.match(callAction, /Notifications\.requestPermissionsAsync/);
  assert.doesNotMatch(room, /PermissionsAndroid\.request|requestPermissionsAsync/);
  assert.match(room, /startCallBackgroundAudio\(callId\)\.then/);
  assert.match(room, /onBackgroundReady\(true\)/);
  assert.match(room, /state === "background" && !backgroundReady\.current/);
  assert.match(room, /call-background-audio-toggle/);
  assert.match(room, /const \[backgroundOptIn, setBackgroundOptIn\] = useState\(false\)/);
  assert.doesNotMatch(room, /Call media paused while UOkay is in the background/);
  assert.match(room, /subscribeCallBackgroundAudioStopped\(callId/);
  assert.match(room, /onDisconnected=\{\(\) => \{ if \(audioReady && !mediaLifecycle\.isDisposed\(\)\) failMedia/);
  assert.match(room, /await stopCallBackgroundAudio\(callId\)/);
  assert.match(room, /registerLocalStop\(mediaLifecycle\.cleanup\)/);
});

test("locking pauses video only, serializes in-flight camera startup, resumes only previous enabled camera", () => {
  const room = read("../src/LiveMediaCall.native.tsx");
  assert.match(room, /cameraWanted\.current = cameraWanted\.current && room\.localParticipant\.isCameraEnabled/);
  assert.match(room, /const pending = cameraQueue\.current\.catch/);
  assert.match(room, /appForeground\.current && AppState\.currentState === "active"/);
  assert.match(room, /const shouldEnable = \(\) => mode === "VIDEO" && mounted\.current && !isMediaStopped\(\)/);
  assert.match(room, /if \(forcePause \|\| !shouldEnable\(\)\) \{\s*await pause\(\)/);
  assert.match(room, /await participant\.setCameraEnabled\(false\)/);
  assert.match(room, /await participant\.setCameraEnabled\(true\);\s*\} finally \{[\s\S]*?if \(!shouldEnable\(\)\) await pause\(\)/);
  assert.match(room, /publication\.source === sdk\.client\.Track\.Source\.Camera\) publication\.setEnabled\(cameraForeground && surfaceVisible\)/);
  assert.match(room, /reconcileCamera\(!active\)/);
});

test("conservative single-layer video avoids aggressive decoder resize churn; acoustic processing is explicit", () => {
  const room = read("../src/LiveMediaCall.native.tsx");
  assert.match(room, /adaptiveStream: false/);
  assert.match(room, /simulcast: false/);
  assert.match(room, /width: 640, height: 360, frameRate: 20/);
  assert.match(room, /maxBitrate: 450_000, maxFramerate: 20/);
  assert.match(room, /degradationPreference: "maintain-resolution"/);
  assert.match(room, /echoCancellation: true, noiseSuppression: true, autoGainControl: true/);
});
