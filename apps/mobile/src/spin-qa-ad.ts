import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { AuthSession, QaSpinStatus, SpinStatus } from "@uokay/contracts";
import { cancelSpinRewardedAd, completeQaSpinAd, getSpinStatus, startSpinRewardedAd } from "./services/api";

const TEST_UNITS = { android: "ca-app-pub-3940256099942544/5224354917", ios: "ca-app-pub-3940256099942544/1712485313" } as const;
const DAY = 24 * 60 * 60 * 1000;
const MAX = 10;
export const qaAdsBuild = process.env.EXPO_PUBLIC_SPIN_QA_ADS === "true";
let initializing: Promise<unknown> | null = null;

async function completedTests(userId: string) {
  const key = `uokay.spin.qa.ad.views.${userId}`;
  const raw = await SecureStore.getItemAsync(key);
  const stored: unknown = raw ? JSON.parse(raw) : [];
  const timestamps = Array.isArray(stored) ? stored.filter((value): value is number => typeof value === "number" && value <= Date.now() && value > Date.now() - DAY) : [];
  return { key, timestamps };
}

export async function qaAdPlaybackRemaining(userId: string) {
  return Math.max(0, MAX - (await completedTests(userId)).timestamps.length);
}

export async function playQaRewardedAd(session: AuthSession, onVerified: (status: SpinStatus) => void, onTestComplete?: (status: QaSpinStatus) => void): Promise<string> {
  if (!qaAdsBuild || (Platform.OS !== "android" && Platform.OS !== "ios")) throw new Error("Test ads require the approved native QA build.");
  const platform = Platform.OS;
  const local = await completedTests(session.user.id);
  if (local.timestamps.length >= MAX) throw new Error("Ten test ad completions on this installation in 24h. Try later.");
  const baseline = await getSpinStatus(session);
  if (!baseline.rewardedAd?.available || baseline.rewardedAd.viewsRemaining <= 0) throw new Error("Rewarded test ads are not enabled or are at the daily limit.");
  const attempt = await startSpinRewardedAd(session, platform, `ad-qa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  try {
    if (attempt.adUnit !== TEST_UNITS[platform]) throw new Error("Only official Google sample ad units are permitted.");
    const sdk = await import("react-native-google-mobile-ads");
    const consent = await sdk.AdsConsent.gatherConsent().catch(() => null);
    if (!consent?.canRequestAds) throw new Error("Test ad consent could not be confirmed. No ad requested.");
    if (!initializing) initializing = sdk.default().initialize().catch(error => { initializing = null; throw error; });
    try { await initializing; } catch { throw new Error("Could not initialize the test ad SDK."); }
    const ad = sdk.RewardedAd.createForAdRequest(attempt.adUnit, {
      requestNonPersonalizedAdsOnly: true,
      serverSideVerificationOptions: { userId: attempt.customData, customData: attempt.customData },
    });
    const earned = await new Promise<boolean>((resolve, reject) => {
      const listeners: Array<() => void> = [];
      let completed = false, settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true; clearTimeout(timer); listeners.forEach(unsubscribe => unsubscribe()); ad.destroy();
        if (error) reject(error); else resolve(completed);
      };
      const timer = setTimeout(() => finish(new Error("Test ad timed out. Try again.")), 180_000);
      listeners.push(ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => { try { void ad.show().catch(() => finish(new Error("Could not display the test ad."))); } catch { finish(new Error("Could not display the test ad.")); } }));
      listeners.push(ad.addAdEventListener(sdk.RewardedAdEventType.EARNED_REWARD, () => { completed = true; }));
      listeners.push(ad.addAdEventListener(sdk.AdEventType.CLOSED, () => finish()));
      listeners.push(ad.addAdEventListener(sdk.AdEventType.ERROR, () => finish(new Error("Test ad unavailable. Try again."))));
      try { ad.load(); } catch { finish(new Error("Could not load the test ad.")); }
    });
    if (!earned) return "Test ad closed before completion. No spin earned.";
    // This is only a local test-playback counter, not provider proof or a reward.
    await SecureStore.setItemAsync(local.key, JSON.stringify([...local.timestamps, Date.now()]));
    const original = baseline.rewardedAd.viewsRemaining;
    for (let index = 0; index < 4; index++) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const status = await getSpinStatus(session);
      if (status.rewardedAd && status.rewardedAd.viewsRemaining < original) {
        onVerified(status);
        return "Server verified an ad completion. Your extra spin is ready.";
      }
    }
    if (onTestComplete) {
      const qa = await completeQaSpinAd(session, attempt.id);
      onTestComplete(qa);
      return "Test ad completed. A separate TEST spin is available. No UCoins or verified ad credit.";
    }
    return "Test video completed. Google sample units may not send server verification; no spin or UCoins were credited.";
  } finally {
    // Cancels only an unverified attempt; verified grants cannot be cancelled.
    await cancelSpinRewardedAd(session, attempt.id).catch(() => undefined);
  }
}
