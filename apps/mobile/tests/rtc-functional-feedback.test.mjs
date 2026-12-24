import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { canApplyCallRecovery } from "../src/call-recovery-guard.ts";
import { rtcQaStatsEnabled, summarizeRtpStats } from "../src/rtc-qa-stats.ts";

test("RTC metadata logging is explicit private QA only", () => {
  assert.equal(rtcQaStatsEnabled(undefined, "wss://rtc-qa.vinodbalakumar.com:443"), false);
  assert.equal(rtcQaStatsEnabled("true", "wss://rtc-qa.vinodbalakumar.com:443"), true);
  for (const url of ["wss://example.com","ws://rtc-qa.vinodbalakumar.com","wss://rtc-qa.vinodbalakumar.com.example.com","wss://user:pass@rtc-qa.vinodbalakumar.com","invalid"]) assert.equal(rtcQaStatsEnabled("true",url),false);
});
test("directional RTP counters only; no raw reports, identifiers, candidate data or payloads", () => {
  const report = new Map([
    ["opaque1",{type:"outbound-rtp",kind:"video", packetsSent:12, bytesSent:900,framesEncoded:4, ssrc:123, address:"private"}],
    ["opaque2",{type:"outbound-rtp",kind:"video",packetsSent:10,bytesSent:500,framesEncoded:2}],
    ["opaque3",{type:"inbound-rtp",kind:"audio",packetsReceived:3,bytesReceived:180,framesDecoded:99}],
    ["opaque4",{type:"candidate-pair",bytesSent:100000,id:"secret"}],
  ]);
  assert.deepEqual(summarizeRtpStats(report,"outbound","video"),{packets:22,bytes:1400,frames:6});
  assert.deepEqual(summarizeRtpStats(report,"inbound","audio"),{packets:3,bytes:180,frames:null});
  assert.deepEqual(summarizeRtpStats(report,"inbound","video"),{packets:null,bytes:null,frames:null});
  assert.deepEqual(summarizeRtpStats(undefined,"outbound","audio"),{packets:null,bytes:null,frames:null});
});
test("incoming acceptance checks mode-specific permission before server accept and stale terminal", () => {
  const app = readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const accept = app.slice(app.indexOf("const acceptIncomingCall"), app.indexOf("const startReport"));
  assert.ok(accept.indexOf("requestCallPermissions(call.mode)") < accept.indexOf("await acceptCall("));
  assert.match(accept,/terminalCallKeysRef\.current\.has/);
});
test("terminal feedback dismiss invalidates recovery, clears call and navigates Recents", () => {
  const app = readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const feedback = app.slice(app.indexOf("? <CallFeedbackScreen"), app.indexOf(": <View testID=\"call-stage-screen\""));
  assert.match(feedback,/key=\{call.id\}/);
  assert.match(feedback,/dismissTerminalCall\(session.user.id, call.id\)/);
  const dismiss = app.slice(app.indexOf("const dismissTerminalCall"),app.indexOf('BackHandler.addEventListener("hardwareBackPress"'));
  for (const token of ["terminalCallKeysRef.current.add","callRecoveryRequestRef.current += 1","callRef.current = null","setCall(null)", 'setScreen("history")']) assert.ok(dismiss.includes(token),token);
  const polling = app.slice(app.indexOf("const pollIncoming"), app.indexOf("const otpRequestInFlight"));
  assert.match(polling,/terminalCallKeysRef\.current\.has/);
  const reconcile = app.slice(app.indexOf("const reconcileCurrentCall"),app.indexOf("void setAudioModeAsync"));
  assert.match(reconcile,/canApplyCallRecovery\(/);
  assert.match(reconcile,/terminalKeys: terminalCallKeysRef\.current/);
});
test("native call uses explicit independent capture, actual SDK state, safe route, and explicit subscription", () => {
  const native = readFileSync(new URL("../src/LiveMediaCall.native.tsx",import.meta.url),"utf8");
  assert.match(native,/configureAudio/);
  assert.match(native,/AndroidAudioTypePresets\.communication/);
  assert.match(native,/audio=\{false\} video=\{false\}/);
  assert.match(native,/autoSubscribe: true/);
  assert.match(native,/await room\.localParticipant\.setMicrophoneEnabled\(true\)/);
  assert.match(native,/await room\.localParticipant\.setCameraEnabled\(true\)/);
  assert.match(native,/useLocalParticipant\(\)/);
  assert.match(native,/!track\.publication\.isMuted/);
  assert.match(native,/TrackSubscriptionFailed/);
  assert.match(native,/rtcQaStatsEnabled\(process\.env\.EXPO_PUBLIC_RTC_QA_STATS, serverUrl\)/);
});

 test("feedback dismissal rejects stale old reservation; a genuinely different call can still arrive", () => {
  const base = { request: 2, latestRequest: 2, requestedUserId:"user-a", activeUserId:"user-a", sameSnapshot:true, currentCallId:"new", locallyEndingId:null, terminalKeys:new Set(["user-a:old"]), previousEnded:false };
  assert.equal(canApplyCallRecovery(base),true);
  assert.equal(canApplyCallRecovery({...base,currentCallId:"old"}),false);
  assert.equal(canApplyCallRecovery({...base,request:1}),false);
  assert.equal(canApplyCallRecovery({...base,sameSnapshot:false}),false);
  assert.equal(canApplyCallRecovery({...base,activeUserId:"user-b"}),false);
  assert.equal(canApplyCallRecovery({...base,locallyEndingId:"new"}),false);
  assert.equal(canApplyCallRecovery({...base,currentCallId:undefined,previousEnded:true}),false);
  assert.equal(canApplyCallRecovery({...base,currentCallId:undefined}),true);
});
