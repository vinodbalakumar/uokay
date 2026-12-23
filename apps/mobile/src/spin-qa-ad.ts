import * as SecureStore from "expo-secure-store";
import type { AuthSession, QaSpinStatus, QaSpinVideoAttempt } from "@uokay/contracts";
import { cancelQaSpinVideo, completeQaSpinVideo, startQaSpinVideo } from "./services/api";

const DAY = 24 * 60 * 60 * 1000;
const MAX = 10;
export const qaAdsBuild = process.env.EXPO_PUBLIC_SPIN_QA_ADS === "true";

async function completedVideos(userId: string) {
  const key = `uokay.spin.qa.ad.views.${userId}`;
  const raw = await SecureStore.getItemAsync(key);
  let stored: unknown = [];
  try { stored = raw ? JSON.parse(raw) : []; } catch { stored = []; }
  const timestamps = Array.isArray(stored) ? stored.filter((value): value is number => typeof value === "number" && value <= Date.now() && value > Date.now() - DAY) : [];
  return { key, timestamps };
}

export async function qaVideoPlaybackRemaining(userId: string) {
  return Math.max(0, MAX - (await completedVideos(userId)).timestamps.length);
}

export async function startQaVideoAttempt(session: AuthSession): Promise<QaSpinVideoAttempt> {
  if (!qaAdsBuild) throw new Error("This video is unavailable in this app build.");
  if ((await completedVideos(session.user.id)).timestamps.length >= MAX) throw new Error("The daily video limit has been reached. Try again later.");
  return startQaSpinVideo(session);
}

export async function completeQaVideo(session: AuthSession, attemptId: string): Promise<QaSpinStatus> {
  const qa = await completeQaSpinVideo(session, attemptId);
  const local = await completedVideos(session.user.id);
  await SecureStore.setItemAsync(local.key, JSON.stringify([...local.timestamps, Date.now()])).catch(() => undefined);
  return qa;
}

export function cancelQaVideo(session: AuthSession, attemptId: string) {
  return cancelQaSpinVideo(session, attemptId);
}
