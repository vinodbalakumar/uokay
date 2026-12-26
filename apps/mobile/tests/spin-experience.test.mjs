import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { spinErrorMessage } from "../src/spin-error.ts";
import { getSpinLayoutMetrics } from "../src/spin-layout.ts";

const source = (file) => readFileSync(join(import.meta.dirname, "../src", file), "utf8");
const wheel = source("SpinRewardWheel.tsx");
const screen = source("SpinWinScreen.tsx");
const history = source("SpinHistoryScreen.tsx");
const rules = source("SpinRulesScreen.tsx");
const app = readFileSync(join(import.meta.dirname, "../App.tsx"), "utf8");
const api = source("services/api.ts");
const controller = readFileSync(join(import.meta.dirname, "../../api/src/spin.controller.ts"), "utf8");

test("wheel renders equal server-configured segments and real artwork; actual odds are disclosed separately", () => {
  assert.match(wheel, /orderedWheelRewards\(rewards\)/);
  assert.match(wheel, /const sweep = 360 \/ count/);
  assert.match(wheel, /Better.*Luck/);
  assert.match(wheel, /<TSpan/);
  assert.match(wheel, /premium-gold-rim/);
  assert.match(wheel, /coin-metal/);
  assert.match(wheel, /SEGMENT_COLORS/);
  assert.match(wheel, /reduceMotionChanged/);
  assert.match(rules, /weightBasisPoints/);
});

test("fixed gold pointer and original brand logo remain stationary outside rotating SVG", () => {
  const pointerAt = wheel.indexOf("styles.pointerOuter");
  const rotatingAt = wheel.indexOf("<Animated.View");
  const logoAt = wheel.indexOf("<UOkayLogo");
  assert.ok(pointerAt >= 0 && pointerAt < rotatingAt);
  assert.ok(logoAt > wheel.indexOf("</Animated.View>"));
  assert.match(wheel, /server-configured rewards/);
});
test("wheel animation uses server ID and survives receipt eligibility change without unmounting", () => {
  assert.match(wheel, /getWheelTargetRotation\(safeRewards, result\.rewardId, result\.credits\)/);
  assert.match(wheel, /SPIN_ANIMATION_MS = 4600/);
  assert.match(wheel, /useNativeDriver: true/);
  assert.match(screen, /\{status \? <>[\s\S]*?<SpinRewardWheel rewards=\{status\.rewards\} result=\{qaResult \? qaWheelTarget : configuredRewardIds\}/);
  assert.doesNotMatch(screen, /status\?\.eligible && stage !== "result"/);
  assert.match(screen, /visibleReceipt = stage !== "intro" \? receipt : null/);
  assert.match(screen, /setTimeout\(\(\) => completeRef\.current\(\), SPIN_ANIMATION_MS \+ 650\)/);
});
test("result overlay uses true receipt, positive and calm zero outcomes and preserves wheel", () => {
  assert.match(screen, /<Modal visible transparent/);
  assert.match(screen, /HOORAY!/);
  assert.match(screen, /Better Luck Next Time/);
  assert.match(screen, /\{receipt\.credits\} UCoins/);
  assert.match(screen, /No reward this time\. No UCoins were added/);
  assert.match(screen, /Updated balance/);
  assert.match(screen, /Current balance/);
  assert.match(screen, /Daily free spin/);
  assert.match(screen, /Earned video spin/);
  assert.match(screen, /spin remaining/);
  assert.match(screen, /dailyRemaining=\{status\?\.eligible \? 1 : 0\}/);
  assert.match(screen, /earnedRemaining=\{adSpins\}/);
  assert.match(screen, /DAILY SPINS ARE FREE/);
  assert.doesNotMatch(screen, /adSpins \+ counts.qaSpins/);
  assert.match(screen, /CONTINUE/);
  assert.doesNotMatch(screen, /onNext=\{[^\n]*spinNext\(/);
});
test("history offers customer-facing transaction details and tolerates older rows", () => {
  for (const field of ["rewardId", "configurationVersion", "source", "status"]) assert.match(history, new RegExp(`${field}\\?:`));
  for (const field of ["Support reference", "Outcome", "Date", "Source", "Status"]) assert.ok(history.includes(`label="${field}"`));
  assert.doesNotMatch(history, /label="Reward ID"|label="Configuration version"/);
  assert.match(history, /Better luck next time/);
});
test("spin errors do not expose infrastructure details", () => {
  assert.equal(spinErrorMessage({ code: "NETWORK_UNAVAILABLE", message: "connect ECONNREFUSED 127.0.0.1:5432" }), "We couldn’t connect. Check your connection and try again.");
  assert.equal(spinErrorMessage({ code: "SPIN_COOLDOWN" }), "Your next spin isn’t ready yet. Refresh to check your availability.");
  assert.match(spinErrorMessage({ code: "SPIN_AD_GRANT_UNAVAILABLE" }), /not been verified/);
  assert.match(spinErrorMessage({ code: "SPIN_AD_LIMIT_REACHED" }), /10 verified ad views/);
  assert.match(spinErrorMessage({ code: "SPIN_CLAIM_STORAGE_ERROR" }), /save your spin request safely/);
});
test("first tap submits source, video controls require playback capability, paid spins disabled", () => {
  assert.match(screen, /onPress=\{spinNext\}/);
  assert.match(screen, /else if \(nextAction\) onSpin\(nextAction\)/);
  assert.match(screen, /onWatchAd && \(usePrivateQa \|\| status\?\.rewardedAd\?\.available\)/);
  assert.match(screen, /Video playback is unavailable right now/);
  assert.doesNotMatch(screen, /Spin packages|Buy Spins/);
  assert.match(screen, /adRemaining/);
  assert.match(app, /setSpinReceipt\(null\); setSpinStage\("wheel"\);/);
  assert.match(api, /idempotencyKey\.startsWith\("spin-ad-"\)/);
});
test("confirmed claims cannot replay on refresh and rapid taps lock synchronously", () => {
  assert.match(app, /spinClaimInProgressRef\.current\s*=\s*true/);
  assert.match(app, /spinClaimInProgressRef\.current\s*\|\|\s*spinRecoveryInProgressRef\.current/);
  assert.match(app, /spinClaimKeyRef\.current\s*=\s*null/);
  assert.match(app, /pendingKey\s*&&\s*!spinClaimInProgressRef\.current/);
  assert.match(app, /requestGeneration !== spinClaimGenerationRef\.current/);
  assert.match(api, /Cache-Control": "no-cache, no-store"/);
  assert.match(controller, /@Post\("claim"\)[\s\S]*?@UseGuards\(UserAuthGuard\)/);
});
test("spin layout keeps wheel within narrow, landscape and scaled-text viewports", () => {
  const viewports = [[320,640,1],[360,740,1],[393,852,1],[844,390,1],[360,740,1.6],[240,320,2]];
  for (const [width,height,fontScale] of viewports) {
    const layout = getSpinLayoutMetrics(width,height,fontScale);
    assert.ok(layout.wheelSize <= width - layout.horizontalPadding*2 - 12);
    assert.ok(layout.wheelSize > 0);
  }
});
test("spin actions do not expand to fill the scrollable viewport", () => {
  assert.doesNotMatch(screen, /primaryAction:\s*\{[^}]*\bflex:\s*1/);
  assert.match(screen, /page:\s*\{\s*flexGrow:\s*1/);
});

test("ready count contains actionable regular and explicitly marked QA video spins", () => {
  assert.match(screen, /readySpins = counts\.totalReady/);
  assert.match(screen, /SPINS"\} READY/);
  assert.match(screen, /Videos watched: \{qaCompleted\}\/10/);
  assert.match(screen, /accessibilityRole="progressbar"/);
  assert.match(screen, /qaCompleted = counts\.qaCompleted/);
  assert.doesNotMatch(screen, /Win UCoins every day/);
  assert.match(screen, /status\.unavailableReason/);
});
