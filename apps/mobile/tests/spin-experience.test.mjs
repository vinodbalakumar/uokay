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
const api = readFileSync(join(import.meta.dirname, "../src/services/api.ts"), "utf8");
const controller = readFileSync(join(import.meta.dirname, "../../api/src/spin.controller.ts"), "utf8");

test("wheel renders the server configured outcomes, including zero, in server order", () => {
  assert.match(wheel, /reward\.credits\s*>=\s*0/);
  assert.match(wheel, /sort\(\(a, b\) => \(a\.sortOrder \?\? 0\) - \(b\.sortOrder \?\? 0\)\)/);
  assert.match(wheel, /weightBasisPoints/);
  assert.match(wheel, /displayName/);
  assert.match(wheel, /safeColor\(reward\.color\)/);
  assert.match(wheel, /reward\.credits === 0 \? \["Better", "Luck"\]/);
  assert.match(wheel, /sweep > 26/);
  assert.match(wheel, /<TSpan/);
  assert.match(wheel, /premium-gold-rim/);
  assert.match(wheel, /SEGMENT_COLORS/);
  assert.match(wheel, /<UOkayLogo/);
  assert.match(wheel, /reduceMotionChanged/);
});

test("fixed gold pointer remains outside the rotating SVG and hub uses the brand logo", () => {
  const pointerAt = wheel.indexOf("styles.pointerOuter");
  const rotatingAt = wheel.indexOf("<Animated.View");
  assert.ok(pointerAt >= 0 && pointerAt < rotatingAt);
  assert.match(wheel, /accessibilityLabel=\{count \? `Prize wheel with \$\{count\} server-configured rewards/);
});

test("wheel animation follows the exact server reward ID when available", () => {
  assert.match(wheel, /result\.rewardId[\s\S]*?reward\.id === result\.rewardId/);
  assert.match(screen, /receipt\?\.rewardId[\s\S]*?rewardId: receipt\.rewardId/);
  assert.match(screen, /result=\{isRevealing \? configuredRewardIds : null\}/);
});

test("zero reward has a calm result and cooldown keeps the configured wheel visible", () => {
  assert.match(screen, /Better Luck Next Time/);
  assert.match(screen, /\{receipt\.credits\} UCoins/);
  assert.match(screen, /Your next free spin is coming soon/);
  assert.match(screen, /styles\.cooldownArtwork[\s\S]*?SpinRewardWheel rewards=\{status\.rewards\}/);
  assert.doesNotMatch(screen, /server-selected reward|selected securely|Configuration v/);
});

test("history offers customer-facing transaction details and tolerates older rows", () => {
  for (const field of ["rewardId", "configurationVersion", "source", "status"]) assert.match(history, new RegExp(`${field}\\?:`));
  for (const field of ["Support reference", "Outcome", "Date", "Source", "Status"]) assert.ok(history.includes(`label="${field}"`));
  assert.doesNotMatch(history, /label="Reward ID"|label="Configuration version"/);
  assert.match(history, /Better luck next time/);
});

test("spin errors use customer-safe copy instead of backend exception messages", () => {
  assert.equal(spinErrorMessage({ code: "NETWORK_UNAVAILABLE", message: "connect ECONNREFUSED 127.0.0.1:5432" }), "We couldn’t connect. Check your connection and try again.");
  assert.equal(spinErrorMessage({ code: "SPIN_COOLDOWN", message: "ConflictException: forbidden query" }), "Your next spin isn’t ready yet. Refresh to check your availability.");
  assert.equal(spinErrorMessage({ code: "SPIN_UNAVAILABLE", statusCode: 409 }), "Spin rewards aren’t available right now. Refresh to check again.");
  assert.equal(spinErrorMessage({ code: "HTTP_500", statusCode: 500 }), "The spin service had a problem. Please try again shortly.");
  assert.equal(spinErrorMessage({ code: "SPIN_CLAIM_STORAGE_ERROR" }), "This device couldn’t save your spin request safely. Check device storage and try again.");
  assert.equal(spinErrorMessage({ code: "UNKNOWN", message: "PrismaClientKnownRequestError" }), "Spin rewards are temporarily unavailable. Please try again.");
});

test("Spin Now submits the claim on the first tap and keeps the approved screen hierarchy", () => {
  assert.match(screen, /if \(stage === "intro"\) onStage\("wheel"\);\s*onSpin\(\);/);
  for (const visibleMockElement of ["SpinTopBar", "SpinCrown", "SpinRewardWheel", "SpinGiftCoins", "Spin Now"]) assert.ok(screen.includes(visibleMockElement));
  assert.match(rules, /Prizes &amp; Rules/);
  assert.match(rules, /weightBasisPoints/);
  assert.match(screen, /Watch Ad & Spin/);
  assert.match(screen, /Rewarded ads are unavailable/);
  assert.match(screen, /Spin packages are unavailable/);
});

test("confirmed claims cannot be replayed by status refresh and rapid taps are locked synchronously", () => {
  assert.match(app, /spinClaimInProgressRef\.current\s*=\s*true/);
  assert.match(app, /spinClaimInProgressRef\.current\s*\|\|\s*spinRecoveryInProgressRef\.current/);
  assert.match(app, /spinClaimKeyRef\.current\s*=\s*null/);
  assert.match(app, /pendingKey\s*&&\s*!spinClaimInProgressRef\.current/);
  assert.match(app, /requestGeneration !== spinClaimGenerationRef\.current/);
  assert.match(api, /Cache-Control": "no-cache, no-store"/);
  assert.equal((controller.match(/private, no-store, no-cache, max-age=0, must-revalidate/g) ?? []).length, 3);
  assert.equal((controller.match(/@Header\("Pragma", "no-cache"\)/g) ?? []).length, 3);
  assert.match(screen, /setTimeout\(onAnimationComplete, 5200\)/);
});

test("spin layout keeps the wheel within narrow, landscape, and scaled-text viewports", () => {
  const viewports = [
    [320, 640, 1], [360, 740, 1], [393, 852, 1], [844, 390, 1], [360, 740, 1.6], [240, 320, 2],
  ];
  for (const [width, height, fontScale] of viewports) {
    const layout = getSpinLayoutMetrics(width, height, fontScale);
    const availableWidth = width - layout.horizontalPadding * 2;
    assert.ok(layout.wheelSize <= availableWidth - 12, `${width}x${height} wheel fits the content width`);
    assert.ok(layout.wheelSize > 0);
    assert.equal(layout.compact, width < 380 || height < 740 || fontScale > 1.2);
  }
});

test("spin actions do not grow to fill the scrollable viewport", () => {
  assert.doesNotMatch(screen, /primaryAction:\s*\{[^}]*\bflex:\s*1/);
  assert.doesNotMatch(screen, /resultCard:\s*\{[^}]*\bflex:\s*1/);
  assert.match(screen, /page:\s*\{\s*flexGrow:\s*1/);
});
