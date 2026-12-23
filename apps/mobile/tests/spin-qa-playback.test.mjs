import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const playback = read("../src/spin-qa-ad.ts");
const screen = read("../src/SpinWinScreen.tsx");
const config = JSON.parse(read("../app.json"));
const pkg = JSON.parse(read("../package.json"));
const wallet = read("../src/WalletAndGifts.tsx");

test("approved native test SDK is pinned and explicitly opt-in", () => {
  assert.equal(pkg.dependencies["react-native-google-mobile-ads"], "17.6.1");
  const plugin = config.expo.plugins.find(p => Array.isArray(p) && p[0] === "react-native-google-mobile-ads");
  assert.match(plugin[1].androidAppId, /^ca-app-pub-3940256099942544~/);
  assert.match(plugin[1].iosAppId, /^ca-app-pub-3940256099942544~/);
  assert.equal(plugin[1].delayAppMeasurementInit, true);
  assert.match(playback, /EXPO_PUBLIC_SPIN_QA_ADS === "true"/);
  assert.match(playback, /canRequestAds/);
  assert.match(playback, /requestNonPersonalizedAdsOnly: true/);
});
test("native completion only changes test playback count, not reward", () => {
  assert.match(playback, /RewardedAdEventType.EARNED_REWARD/);
  assert.match(playback, /AdEventType.CLOSED/);
  assert.match(playback, /AdEventType.ERROR/);
  assert.match(playback, /ad.destroy/);
  assert.match(playback, /verified an ad completion/);
  assert.match(playback, /no spin or UCoins were credited/);
  assert.doesNotMatch(playback, /claimSpinReward\(/);
  assert.match(playback, /const MAX = 10/);
  assert.match(screen, /QA test ads remaining/);
});
test("demo coins use existing wallet and explicitly label sample purchase", () => {
  assert.match(wallet, /qaCoinPackages/);
  assert.match(wallet, /No money will be charged/);
  assert.match(wallet, /TEST \$/);
  assert.match(wallet, /simulateQaCoinPurchase\(/);
});

test("separate QA test spin and UPI-style cart never call real spin or wallet ledger",()=>{
  const experience=read("../src/QaSpinExperience.tsx");
  const service=read("../../api/src/spin.service.ts");
  const controller=read("../../api/src/spin.controller.ts");
  assert.match(experience,/UPI-style TEST payment/);
  assert.match(experience,/No account ID, QR code, bank details or real UPI request/);
  assert.match(experience,/No reward issued/);
  assert.match(experience,/claimQaTestSpin/);
  assert.doesNotMatch(experience,/claimSpinReward|simulateQaCoinPurchase/);
  assert.match(service,/SDK_COMPLETED_UNVERIFIED/);
  assert.match(service,/qa_spin_operations/);
  assert.match(service,/QA_SPIN_SIMULATION_ENABLED/);
  assert.match(controller,/@Post\("qa\/ad-complete"\)/);
  assert.match(playback,/if \(!earned\) return/);
  assert.match(playback,/completeQaSpinAd\(session, attempt.id\)/);
});
test("QA spin labels contain readable separators rather than replacement glyphs",()=>{
  assert.doesNotMatch(screen, /\uFFFD/);
  assert.match(screen, /Test Spin · \{qaStatus\.availableTestSpins\} available/);
  assert.match(screen, /Buy Spins · TEST/);
});
