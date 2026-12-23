import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { AuthSession, QaSpinStatus, SpinRewardedAdAttempt } from "@uokay/contracts";
import { cancelSpinRewardedAd, completeQaSpinAd, getSpinStatus, startSpinRewardedAd } from "./services/api";

const TEST_UNITS = { android: "ca-app-pub-3940256099942544/5224354917", ios: "ca-app-pub-3940256099942544/1712485313" } as const;
const DAY = 24 * 60 * 60 * 1000;
const MAX = 10;
export const qaAdsBuild = process.env.EXPO_PUBLIC_SPIN_QA_ADS === "true";

async function completedVideos(userId: string) {
  const key = `uokay.spin.qa.ad.views.${userId}`;
  const raw = await SecureStore.getItemAsync(key);
  const stored: unknown = raw ? JSON.parse(raw) : [];
  const timestamps = Array.isArray(stored) ? stored.filter((value): value is number => typeof value === "number" && value <= Date.now() && value > Date.now() - DAY) : [];
  return { key, timestamps };
}

export async function qaVideoPlaybackRemaining(userId: string) {
  return Math.max(0, MAX - (await completedVideos(userId)).timestamps.length);
}

export type SelectedQaVideo = { uri: string; fileName: string | null; fileSize: number | null };
export function isVinodQaVideo(video: SelectedQaVideo): boolean {
  return video.fileName?.toLowerCase() === "videoplayback.mp4" && video.fileSize === 10_824_888 && /^(content|file):\/\//i.test(video.uri);
}

export async function startQaVideoAttempt(session: AuthSession): Promise<SpinRewardedAdAttempt> {
  if (!qaAdsBuild || (Platform.OS !== "android" && Platform.OS !== "ios")) throw new Error("This video is unavailable in this app build.");
  const local = await completedVideos(session.user.id);
  if (local.timestamps.length >= MAX) throw new Error("The daily video limit has been reached. Try again later.");
  const baseline = await getSpinStatus(session);
  if (!baseline.rewardedAd?.available || baseline.rewardedAd.viewsRemaining <= 0) throw new Error("Video spins are unavailable or at the daily limit.");
  const attempt = await startSpinRewardedAd(session, Platform.OS, `video-qa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  if (attempt.adUnit !== TEST_UNITS[Platform.OS]) {
    await cancelSpinRewardedAd(session, attempt.id).catch(() => undefined);
    throw new Error("The video spin is not enabled for this account.");
  }
  return attempt;
}

export async function completeQaVideo(session: AuthSession, attemptId: string): Promise<QaSpinStatus> {
  const qa = await completeQaSpinAd(session, attemptId);
  const local = await completedVideos(session.user.id);
  await SecureStore.setItemAsync(local.key, JSON.stringify([...local.timestamps, Date.now()])).catch(() => undefined);
  return qa;
}

export function cancelQaVideo(session: AuthSession, attemptId: string) {
  return cancelSpinRewardedAd(session, attemptId);
}
