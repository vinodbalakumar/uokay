import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const playback = read("../src/spin-qa-ad.ts");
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
  assert.match(screen, /getQaSpinVideoSource\(session\)/);
  assert.match(screen, /startQaVideoAttempt/);
  assert.doesNotMatch(screen, /ImagePicker|launchImageLibraryAsync|mediaTypes/);
  assert.match(videoRoute, /@Get\("qa\/video\/metadata"\)\s+@UseGuards\(UserAuthGuard\)/);
  assert.match(videoRoute, /@Get\("qa\/video"\)\s+@UseGuards\(UserAuthGuard\)/);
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
  assert.match(screen, /completeQaVideo\(session, videoAttempt\)/);
  assert.match(screen, /cancelQaVideo\(session, attempt\)/);
  assert.match(playback, /completeQaSpinVideo\(session, attemptId\)/);
  assert.doesNotMatch(playback, /claimSpinReward\(/);
  assert.match(playback, /const MAX = 10/);
  assert.match(read("../../api/src/spin.service.ts"), /QA_SPIN_SIMULATION_ENABLED/);
  assert.match(read("../../api/src/spin.service.ts"), /qaCounts\(tx,userId\)\)\.ads >= 10/);
});

test("demo coins use existing wallet and explicitly label sample purchase", () => {
  assert.match(wallet, /qaCoinPackages/);
  assert.match(wallet, /No money will be charged/);
  assert.match(wallet, /TEST \$/);
  assert.match(wallet, /simulateQaCoinPurchase\(/);
});

test("separate QA spin and UPI-style cart never call real spin or wallet ledger", () => {
  const experience = read("../src/QaSpinExperience.tsx");
  const service = read("../../api/src/spin.service.ts");
  const controller = read("../../api/src/spin.controller.ts");
  assert.match(experience, /UPI-style TEST payment/);
  assert.match(experience, /No account ID, QR code, bank details or real UPI request/);
  assert.match(experience, /No reward issued/);
  assert.match(experience, /claimQaTestSpin/);
  assert.doesNotMatch(experience, /claimSpinReward|simulateQaCoinPurchase/);
  assert.match(service, /SDK_COMPLETED_UNVERIFIED/);
  assert.match(service, /qa_spin_operations/);
  assert.match(controller, /@Post\("qa\/ad-complete"\)/);
});

test("Spin page uses ordinary video and spin labels", () => {
  assert.doesNotMatch(screen, /\uFFFD/);
  assert.match(screen, /Watch Video/);
  assert.match(screen, /VIDEO SPINS/);
  assert.match(screen, /Buy Spins/);
  assert.doesNotMatch(screen, /Watch Test Ad|Test Spin|QA test ads/);
});
