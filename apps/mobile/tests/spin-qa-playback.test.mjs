import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const playback = read("../src/spin-qa-ad.ts");
import { configuredQaWheelTarget, nextQaVideoPhase, nextSpinAction, qaSpinReadyCounts, qaVideoReadyMessage, qaVideoAvailability } from "../src/spin-qa-state.ts";
const screen = read("../src/SpinWinScreen.tsx");
const videoPlayer = read("../src/QaSpinVideoPlayer.tsx");
const api = read("../src/services/api.ts");
const videoRoute = read("../../api/src/spin.controller.ts");
const videoService = read("../../api/src/spin-qa-video.service.ts");
const config = JSON.parse(read("../app.json"));
const pkg = JSON.parse(read("../package.json"));
const wallet = read("../src/WalletAndGifts.tsx");

test("native video player is pinned and private playback stays explicitly opt-in", () => {
  assert.match(pkg.dependencies["expo-video"], /^~58\./);
  assert.ok(config.expo.plugins.includes("expo-video"));
  assert.equal(pkg.dependencies["react-native-google-mobile-ads"], "17.6.1");
  const plugin = config.expo.plugins.find(p => Array.isArray(p) && p[0] === "react-native-google-mobile-ads");
  assert.match(plugin[1].androidAppId, /^ca-app-pub-3940256099942544~/);
  assert.match(plugin[1].iosAppId, /^ca-app-pub-3940256099942544~/);
  assert.equal(plugin[1].delayAppMeasurementInit, true);
  assert.match(playback, /EXPO_PUBLIC_SPIN_QA_ADS === "true"/);
});

test("Watch Video uses the authenticated private API stream and validates server metadata", () => {
  assert.match(api, /getQaSpinVideoSource/);
  assert.match(api, /API_ROUTES\.spinQaVideoMetadata/);
  assert.match(api, /Authorization: `Bearer \$\{token\}`/);
  assert.match(api, /If-Range/);
  assert.match(api, /QA_SPIN_VIDEO_SHA256/);
  assert.match(api, /QA_SPIN_VIDEO_BYTES/);
  assert.match(screen, /getQaSpinVideoSource\(target, attempt\.id, controller\.signal\)/);
  assert.match(screen, /startQaVideoAttempt/);
  assert.doesNotMatch(screen, /ImagePicker|launchImageLibraryAsync|mediaTypes/);
  assert.match(videoRoute, /@Get\("qa\/video\/metadata"\)\s+@UseGuards\(UserAuthGuard\)/);
  assert.match(videoRoute, /@Get\("qa\/video"\)\s+@UseGuards\(UserAuthGuard\)/);
  assert.match(videoRoute, /@Get\("qa\/video\/download"\)\s+@UseGuards\(UserAuthGuard\)/);
  assert.match(videoRoute, /@Post\("qa\/video\/start"\)\s+@UseGuards\(UserAuthGuard\)/);
  assert.match(videoRoute, /@Post\("qa\/video\/complete"\)\s+@UseGuards\(UserAuthGuard\)/);
  assert.match(videoRoute, /@Post\("qa\/video\/cancel"\)\s+@UseGuards\(UserAuthGuard\)/);
  assert.match(videoRoute, /Accept-Ranges/);
  assert.match(videoRoute, /Content-Length/);
  assert.match(videoRoute, /Content-Range/);
  assert.match(videoRoute, /status\(416\)/);
  assert.match(videoRoute, /private, no-store/);
  assert.match(videoService, /SPIN_QA_VIDEO_PATH/);
  assert.match(videoService, /createHash\("sha256"\)/);
  assert.match(videoService, /qaDemoEnabled\("QA_SPIN_SIMULATION_ENABLED"\)/);
});

test("only natural full playback completion can request a test spin", () => {
  assert.match(videoPlayer, /addListener\("playToEnd"/);
  assert.match(videoPlayer, /nativeControls=\{false\}/);
  assert.match(videoPlayer, /allowsPictureInPicture=\{false\}/);
  assert.match(videoPlayer, /state !== "active"\) cancel/);
  assert.match(screen, /completeQaVideo\(attempt\.session, attempt\.id\)/);
  assert.match(screen, /cancelQaVideo\(attempt\.session, attempt\.id\)/);
  assert.match(playback, /completeQaSpinVideo\(session, attemptId\)/);
  assert.doesNotMatch(playback, /claimSpinReward\(/);
  assert.doesNotMatch(playback, /SecureStore|completedVideos|qaVideoPlaybackRemaining/);
  assert.match(screen, /onRetryCompletion/);
  assert.match(videoPlayer, /onPress=\{onRetryCompletion\}/);
  assert.match(screen, /key=\{videoAttempt\}/);
  assert.match(read("../../api/src/spin.service.ts"), /QA_SPIN_SIMULATION_ENABLED/);
  assert.match(read("../../api/src/spin.service.ts"), /qaCounts\(tx,userId\)\)\.ads >= 10/);
});

test("recharge stays disabled with no simulated checkout or fake price in normal wallet", () => {
  assert.match(wallet, /Recharge unavailable/);
  assert.match(wallet, /disabled=\{true\}/);
  assert.match(wallet, /NO CASH VALUE/);
  assert.doesNotMatch(wallet, /qaCoinPackages|simulateQaCoinPurchase\(|TEST \$|Simulate test purchase/);
});

test("earned QA spin has no purchase or cart and never calls real wallet ledger", () => {
  const experience = screen;
  const service = read("../../api/src/spin.service.ts");
  const controller = read("../../api/src/spin.controller.ts");
  assert.doesNotMatch(experience, /UPI-style TEST payment|checkoutQaSpinCart|Browse test packages|status\.packages/);
  assert.doesNotMatch(service, /qaCart\(|QA_SPIN_PACKAGES/);
  assert.doesNotMatch(controller, /@Post\("qa\/cart"\)/);
  assert.doesNotMatch(api, /checkoutQaSpinCart/);
  assert.match(experience, /No UCoins added/);
  assert.match(experience, /claimQaTestSpin/);
  assert.doesNotMatch(experience, /claimSpinReward|simulateQaCoinPurchase|Private QA video spin|QaSpinExperience/);
  assert.match(service, /SDK_COMPLETED_UNVERIFIED/);
  assert.match(service, /qa_spin_operations/);
  assert.match(controller, /@Post\("qa\/ad-complete"\)/);
});

test("Spin page uses ordinary video and spin labels", () => {
  assert.doesNotMatch(screen, /\uFFFD/);
  assert.match(screen, /Watch Video/);
  assert.match(screen, /VIDEO SPINS/);
  assert.doesNotMatch(screen, /Buy Spins|Spin packages|qaStep|status\.packages/);
  assert.doesNotMatch(screen, /Watch Test Ad|Test Spin|QA test ads/);
});


test("iOS repeat after natural completion returns to idle and a new watch is possible", () => {
  let phase = nextQaVideoPhase("idle","start");
  assert.equal(phase,"starting");
  assert.equal(nextQaVideoPhase(phase,"start"),"starting");
  phase=nextQaVideoPhase(phase,"started");
  phase=nextQaVideoPhase(phase,"ended");
  assert.equal(phase,"completing");
  assert.equal(nextQaVideoPhase(phase,"ended"),"completing");
  phase=nextQaVideoPhase(phase,"settled");
  assert.equal(phase,"idle");
  assert.equal(nextQaVideoPhase(phase,"start"),"starting");
  assert.doesNotMatch(screen, /applyQa\(next\);[^]*?setQaSpinOpen\(true\);[^]*?Video completed/);
});

test("failed completion retries same phase; cancel and stale end cannot complete", () => {
  let phase = nextQaVideoPhase("completing","completionFailed");
  assert.equal(phase,"completionFailed");
  assert.equal(nextQaVideoPhase(phase,"start"),phase);
  assert.equal(nextQaVideoPhase(phase,"retryCompletion"),"completing");
  phase=nextQaVideoPhase("playing","cancel");
  assert.equal(phase,"cancelling");
  assert.equal(nextQaVideoPhase(phase,"ended"),phase);
  assert.equal(nextQaVideoPhase(phase,"settled"),"idle");
});

test("authoritative state counts actual ready actions only; no fabricated quota while unavailable", () => {
  assert.deepEqual(qaSpinReadyCounts(null,false,0,true),{qaRemaining:null,qaCompleted:null,qaSpins:0,regularSpins:0,totalReady:0});
  const first=qaSpinReadyCounts({testOnly:true,availableTestSpins:1,sampleViewsRemaining:9},true,0,true);
  assert.deepEqual(first,{qaRemaining:9,qaCompleted:1,qaSpins:1,regularSpins:1,totalReady:2});
  const second=qaSpinReadyCounts({testOnly:true,availableTestSpins:2,sampleViewsRemaining:8},false,0,true);
  assert.equal(second.qaCompleted,2); assert.equal(second.totalReady,2);
  assert.equal(qaSpinReadyCounts({testOnly:true,availableTestSpins:2,sampleViewsRemaining:8},false,0,false).totalReady,0);
});


test("iOS never hands AVPlayer bearer-protected network media; Android retains current-token range path", () => {
  assert.match(api,/if \(Platform\.OS !== "ios"\)/);
  assert.match(api,/headers: \{ Authorization: `Bearer \$\{currentToken\(\)\}`, "If-Range"/);
  assert.match(api,/API_ROUTES\.spinQaVideoDownload\}\$\{attemptQuery\}/);
  assert.match(api,/redirect: "error", credentials: "omit"/);
  assert.match(api,/prepareVerifiedPrivateMedia\(response, metadata, createPrivateQaVideoFile, signal\)/);
  assert.match(api,/source: \{ uri: prepared\.uri, headers: \{\} \}/);
  assert.match(api,/memorySession\?\.user\.id !== session\.user\.id/);
  assert.match(screen,/preparing\.current\?\.abort\(\)/);
  assert.match(screen,/attempt\.release\?\.\(\)/);
  assert.match(videoService,/assertOpenDownloadGrant\(userId, attemptId\)/);
  const cache = read("../src/private-qa-video-cache.ts");
  assert.match(cache,/new Directory\(Paths\.cache, "uokay-private-qa-video"\)/);
  assert.match(cache,/file\.digest\("SHA-256"\)/);
  assert.match(cache,/file\.delete\(\)/);
  assert.doesNotMatch(cache,/console\.|Paths\.document|downloadFileAsync/);
});

test("single spin action deterministically recovers pending claims before fresh daily, verified video or QA video",()=>{
  const available={pendingRegular:false,pendingQa:false,qaKnown:true,dailyEligible:true,regularVideoSpins:2,qaSpins:4};
  assert.equal(nextSpinAction(available),"DAILY_FREE");
  assert.equal(nextSpinAction({...available,dailyEligible:false}),"REWARDED_AD");
  assert.equal(nextSpinAction({...available,dailyEligible:false,regularVideoSpins:0}),"qa-video");
  assert.equal(nextSpinAction({...available,pendingRegular:true,pendingQa:true}),"retry-regular");
  assert.equal(nextSpinAction({...available,pendingQa:true,qaSpins:0}),"qa-video");
  assert.equal(nextSpinAction({...available,pendingQa:true,qaKnown:false}),null);
  assert.equal(nextSpinAction({...available,dailyEligible:false,regularVideoSpins:0,qaKnown:false}),null);
  assert.match(screen,/else if \(nextAction === "qa-video"\) void submitQaSpin\(\)/);
  assert.match(screen,/onNext=\{\(\) => \{ setQaResult\(undefined\); onStage\("intro"\); \}\}/);
  assert.equal((screen.match(/<SpinRewardWheel /g)||[]).length,1);
  assert.doesNotMatch(screen,/Private QA video spin|QaSpinExperience/);
});


test("configured video outcome uses only the exact server reward and version, never legacy A-D artwork",()=>{
 const rewards=[{id:"zero",credits:0},{id:"winner",credits:25}];
 const status={configurationVersion:3,rewards};
 const receipt={id:"claim",rewardId:"winner",credits:25,configurationVersion:3,awardIssued:false};
 assert.deepEqual(configuredQaWheelTarget(receipt,status),{id:"claim",rewardId:"winner",credits:25});
 assert.equal(configuredQaWheelTarget({...receipt,configurationVersion:4},status),null);
 assert.equal(configuredQaWheelTarget({...receipt,credits:50},status),null);
 assert.equal(configuredQaWheelTarget({...receipt,awardIssued:true},status),null);
 assert.equal(configuredQaWheelTarget({id:"old",segment:"A"},status),null);
 assert.match(screen,/Private simulation only. Your balance is unchanged/);
 assert.doesNotMatch(screen,/Test outcome:|Test video spin|test video spins:|test video spins ready/);
 assert.match(screen,/simulationRemaining/);
 assert.match(screen,/qaResult \? "Better Luck Next Time"/);
 assert.match(screen,/qaResult \? <Text style=\{styles\.resultAmountText\}>No UCoins added<\/Text>/);
 assert.doesNotMatch(screen,/QA_WHEEL_SEGMENTS|testMode=|qaResult\.segment/);
});

test("persistent top close cancels early video without a duplicate bottom action and protects completion",()=>{
 assert.match(videoPlayer,/testID="watch-video-close"/);
 assert.match(videoPlayer,/accessibilityLabel="Close video"/);
 assert.match(videoPlayer,/disabled=\{saving\}/);
 assert.match(videoPlayer,/if \(saving\) return;/);
 assert.match(videoPlayer,/settled\.current = true;[\s\S]*?onCancel\("closed"\)/);
 assert.match(screen,/stickyHeaderIndices=\{\[0\]\}/);
 assert.match(read("../src/SpinTopBar.tsx"),/close \? "close" : "chevron-back"/);
 assert.equal((videoPlayer.match(/accessibilityLabel="Close video"/g)||[]).length,1);
});

test("Watch Video requires both authoritative remaining views and read-only verified clip readiness", () => {
  const qa = {testOnly:true, sampleViewsRemaining:7, availableTestSpins:1};
  assert.equal(qaVideoAvailability(null,false,"checking"),"checking");
  assert.equal(qaVideoAvailability(null,true,"ready"),"unavailable");
  assert.equal(qaVideoAvailability(qa,false,"checking"),"checking");
  assert.equal(qaVideoAvailability(qa,false,"unavailable"),"unavailable");
  assert.equal(qaVideoAvailability(qa,false,"ready"),"ready");
  assert.equal(qaVideoAvailability({...qa,sampleViewsRemaining:0},false,"unavailable"),"limit");
  for (const invalid of [NaN, -1, 1.5, 11, undefined]) assert.equal(qaVideoAvailability({...qa,sampleViewsRemaining:invalid},false,"ready"),"unavailable");
  assert.equal(qaVideoAvailability({...qa,testOnly:false},false,"ready"),"unavailable");
  // Existing server-confirmed test spins are not revoked merely because the clip
  // is temporarily unavailable for starting an additional playback.
  assert.equal(qaSpinReadyCounts(qa,false,0,true).qaSpins,1);
  const preflight=api.slice(api.indexOf("export async function checkQaSpinVideoAvailability"),api.indexOf("export type QaSpinVideoSource"));
  assert.match(preflight,/API_ROUTES.spinQaVideoMetadata/);
  assert.match(preflight,/qaOwnerToken\(session, generation\)/);
  assert.match(preflight,/approvedQaVideoMetadata\(metadata\)/);
  assert.doesNotMatch(preflight,/method: "POST"|spinQaVideoStart|spinQaVideoComplete|claim|download/i);
  assert.match(screen,/if \(next.testOnly === true && next.sampleViewsRemaining > 0 && \(checkMedia \|\| qaMediaRef.current !== "ready"\)\)/);
  assert.match(screen,/await checkQaSpinVideoAvailability\(target\)/);
  assert.match(screen,/qaVideoAvailability\(qaStatus, qaError, qaMediaRef.current\) !== "ready"/);
  assert.match(screen,/privateVideoAvailability === "ready" \? \(\) => void watchVideo/);
  assert.match(screen,/testID="spin-video-retry"[^\n]*refreshQa\(session, true\)/);
  assert.match(screen,/Boolean\(qaAdsBuild && session && !externalWatchAd\)/);
});

test("video completion notice follows the current authoritative unspent count, never a stale event",()=>{
  const first={testOnly:true,availableTestSpins:1,sampleViewsRemaining:9};
  const consumed={...first,availableTestSpins:0};
  const banked={...first,availableTestSpins:3};
  assert.equal(qaVideoReadyMessage(first,true,false),"1 simulation video spin ready.");
  assert.equal(qaVideoReadyMessage(banked,true,false),"3 simulation video spins ready.");
  assert.equal(qaVideoReadyMessage({...banked,availableTestSpins:2},true,false),"2 simulation video spins ready.");
  assert.equal(qaVideoReadyMessage(consumed,true,false),"");
  assert.equal(qaVideoReadyMessage(first,false,false),"");
  assert.equal(qaVideoReadyMessage(null,true,false),"");
  for(const invalid of [-1,1.5,Infinity,NaN]) assert.equal(qaVideoReadyMessage({...first,availableTestSpins:invalid},true,false),"");
  assert.equal(qaVideoReadyMessage({...first,testOnly:false},true,false),"");
  assert.equal(qaVideoReadyMessage(first,true,true),"","Pending/rejected/ambiguous claim must not advertise an unspent spin");
  assert.match(screen,/qaVideoReadyMessage\(qaStatus, videoCompletionNotice,[\s\S]*?qaPending !== false[^\n]*qaClaimBusy/);
  assert.match(screen,/setQaStatus\(null\); setVideoCompletionNotice\(false\); setQaPending\(false\)/);
  assert.match(screen,/qaRead.current !== read/);
  assert.match(screen,/if \(!qaVideoReadyMessage\(next, true, false\)\) setVideoCompletionNotice\(false\)/);
  assert.doesNotMatch(screen,/Video completed\. A spin is ready\./);
  assert.match(screen,/onNext=\{\(\) => \{ setQaResult\(undefined\); onStage\("intro"\); \}\}/);
});
