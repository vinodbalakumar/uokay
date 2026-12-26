import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {BACKGROUND_WAITING_LEASE_INTEGRATED, BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED, activeCallOverlayDecision, confirmedActiveOverlaySnapshot, MAX_BACKGROUND_WAIT_LEASE_MS, acceptBackgroundWaitingAdmission, waitingOverlayDecision, waitingOverlayFallback} from "../src/background-waiting-overlay.ts";
const source = path => readFileSync(new URL(path,import.meta.url),"utf8");
const request = {id:"lease-id",accountId:"account",installationId:"install",registrationId:"registration",mode:"AUDIO"};
const reply = {id:"lease-id",mode:"AUDIO",backgroundEnabled:true,expiresAt:new Date(60_000).toISOString()};
const lease = acceptBackgroundWaitingAdmission(reply,request,1_000);
const input = {featureEnabled:true,authenticatedLeaseIntegration:true,optedIn:true,permissionGranted:true,foreground:false,accountId:"account",lease,nowMs:1_000};

test("no default background overlay until authenticated lease delivery integration exists",()=>{
  assert.equal(BACKGROUND_WAITING_LEASE_INTEGRATED,false);
  assert.deepEqual(waitingOverlayDecision({...input,authenticatedLeaseIntegration:BACKGROUND_WAITING_LEASE_INTEGRATED}),{show:false,reason:"background-waiting-unavailable"});
  assert.equal(waitingOverlayDecision({...input,featureEnabled:false}).show,false);
});
test("only confirmed matching admission allows bounded display; absent/expired/revoked lease closes",()=>{
  assert.ok(lease);
  assert.deepEqual(waitingOverlayDecision(input),{show:true,ttlMs:MAX_BACKGROUND_WAIT_LEASE_MS});
  assert.deepEqual(waitingOverlayDecision({...input,nowMs:59_750}),{show:true,ttlMs:250});
  for(const patch of [{optedIn:false},{permissionGranted:false},{foreground:true},{accountId:"other"},{lease:null},{nowMs:60_000}])
    assert.equal(waitingOverlayDecision({...input,...patch}).show,false);
  for(const patch of [{id:"other"},{mode:"VIDEO"},{backgroundEnabled:false},{expiresAt:"invalid"},{expiresAt:new Date(0).toISOString()}])
    assert.equal(acceptBackgroundWaitingAdmission({...reply,...patch},request,1_000),null);
  assert.equal(acceptBackgroundWaitingAdmission(reply,{...request,registrationId:""},1_000),null);
  assert.match(waitingOverlayFallback("overlay-permission-required"),/Return to UOkay/);
});
test("native overlay is small, opt-in, OS-granted, lease bounded, process scoped and safe by default",()=>{
  const native=source("../plugins/WaitingOverlayPackage.kt");
  assert.match(native,/BACKGROUND_LEASE_INTEGRATED = false/);
  assert.match(native,/!userOptedIn \|\| !foreground/);
  assert.match(native,/Settings.canDrawOverlays\(context\)/);
  assert.match(native,/TYPE_APPLICATION_OVERLAY/);
  assert.match(native,/FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL/);
  assert.match(native,/val width = dp\(142\)/);
  assert.match(native,/SystemClock.elapsedRealtime\(\) < deadline/);
  assert.match(native,/onHostResume\(\) \{ main.post \{ foreground = true; clear\(\)/);
  assert.match(native,/onHostDestroy\(\) \{ main.post \{ foreground = false; clear\(\)/);
  assert.match(native,/Dismiss waiting bubble/);
  assert.match(native,/presence_video_online else android.R.drawable.sym_action_call/);
  assert.match(native,/if \(activeKind != "ACTIVE"\) return "Waiting"/);
  assert.match(native,/eligible\(\) && ValueAnimator.areAnimatorsEnabled\(\)/);
  assert.match(native,/getLaunchIntentForPackage/);
  assert.doesNotMatch(native,/startForegroundService|AccessibilityService|MediaRecorder|AudioRecord|FLAG_SHOW_WHEN_LOCKED|FLAG_TURN_SCREEN_ON|MATCH_PARENT/);
});
test("native CNG is opt-in and runtime does not invoke permissions or arm before integration",()=>{
  const require=createRequire(import.meta.url), plugin=require("../plugins/with-waiting-overlay.js");
  const config={};
  const old=process.env.EXPO_PUBLIC_UOKAY_WAITING_OVERLAY; delete process.env.EXPO_PUBLIC_UOKAY_WAITING_OVERLAY;
  try { assert.equal(plugin(config),config); } finally { if(old!==undefined) process.env.EXPO_PUBLIC_UOKAY_WAITING_OVERLAY=old; }
  const template="PackageList(this).packages.apply {\n}";
  assert.equal(plugin.addPackage(plugin.addPackage(template)),plugin.addPackage(template));
  const bridge=source("../src/waiting-overlay-bridge.native.ts");
  assert.match(bridge,/BACKGROUND_WAITING_LEASE_INTEGRATED && process.env.EXPO_PUBLIC_UOKAY_WAITING_OVERLAY === "1"/);
  assert.match(bridge,/input.lease.installationId !== input.installationId \|\| input.lease.registrationId !== input.registrationId/);
  assert.match(bridge,/!configured\(\) \|\| !optedIn \|\| AppState.currentState !== "active"/);
  assert.doesNotMatch(source("../App.tsx"),/prepareWaitingOverlay|requestWaitingOverlayPermission/);
});

test("active call outside indicator is distinct and fail-closed without verified controller",()=>{
  assert.equal(BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED,false);
  const call = {id:"active-call",accountId:"account",mode:"VIDEO",status:"ACTIVE",mediaConnected:true,muted:true,durationMs:10_000,observedAtMs:1000};
  const input = {featureEnabled:true,controllerIntegrated:true,optedIn:true,permissionGranted:true,foreground:false,accountId:"account",call,nowMs:1500};
  assert.deepEqual(activeCallOverlayDecision(input),{show:true,ttlMs:14500,durationMs:10500,muted:true});
  for(const patch of [{controllerIntegrated:false},{foreground:true},{accountId:"other"},{call:null},{nowMs:16000},{call:{...call,mediaConnected:false}}])
    assert.equal(activeCallOverlayDecision({...input,...patch}).show,false);
  const native=source("../plugins/WaitingOverlayPackage.kt");
  assert.match(native,/ACTIVE_CALL_CONTROLLER_INTEGRATED = false/);
  assert.match(native,/activeKind = "ACTIVE"/);
  assert.match(native,/Dismiss active call bubble without ending call/);
  assert.match(native,/if \(callMuted\) "Muted \$duration" else "Call \$duration"/);
  assert.doesNotMatch(native,/setMicrophoneEnabled|endCall\(|stopAudioSession/);
});
test("real active SDK controller and accepted call must agree; ordinary pages cannot fabricate active state",()=>{
  const call={id:"call",status:"ACTIVE",mode:"AUDIO",provider:"LIVEKIT_LOCAL",startedAt:new Date(1000).toISOString()};
  const controller={callId:"call",mediaConnected:true,microphoneEnabled:false};
  const input={accountId:"account",call,controller,stoppedCallId:null,nowMs:1500};
  assert.deepEqual(confirmedActiveOverlaySnapshot(input),{id:"call",accountId:"account",mode:"AUDIO",status:"ACTIVE",mediaConnected:true,muted:true,durationMs:500,observedAtMs:1500});
  for(const patch of [{stoppedCallId:"call"},{controller:null},{controller:{...controller,callId:"other"}},{controller:{...controller,mediaConnected:false}},{call:{...call,status:"RINGING"}},{call:{...call,provider:"QA_SIMULATION"}},{call:{...call,startedAt:null}}])
    assert.equal(confirmedActiveOverlaySnapshot({...input,...patch}),null);
  const app=source("../App.tsx"), live=source("../src/LiveMediaCall.native.tsx"), p2p=source("../src/P2pMediaCall.native.tsx");
  assert.match(app,/!BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED \|\| !outsideActiveOptIn/);
  assert.match(app,/mediaConnected: activeMediaControls.controls.mediaConnected/);
  assert.match(live,/mediaConnected: connection === "connected" && captureReady && !isMediaStopped\(\)/);
  assert.match(p2p,/mediaConnected: connected && !stopped.current && transport.current\?\.isConnected\(\) === true/);
});
test("auth API adapter binds current installation and exact server response; no current registration ID fabrication",()=>{
  const api=source("../src/services/api.ts");
  assert.match(api,/!BACKGROUND_WAITING_LEASE_INTEGRATED \|\| !optedIn \|\| !registration.registrationId/);
  assert.match(api,/installationId !== registration.installationId/);
  assert.match(api,/API_ROUTES.waitingCallLease\(lease.id\)\+"\/background"/);
  assert.match(api,/acceptBackgroundWaitingAdmission\(response,/);
});