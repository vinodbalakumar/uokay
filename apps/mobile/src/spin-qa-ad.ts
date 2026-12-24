import type { AuthSession, QaSpinStatus, QaSpinVideoAttempt } from "@uokay/contracts";
import { cancelQaSpinVideo, completeQaSpinVideo, startQaSpinVideo } from "./services/api";

export const qaAdsBuild = process.env.EXPO_PUBLIC_SPIN_QA_ADS === "true";

export async function startQaVideoAttempt(session: AuthSession): Promise<QaSpinVideoAttempt> {
  if (!qaAdsBuild) throw new Error("This video is unavailable in this app build.");
  // Stable for this one HTTP invocation including transport retries. A new
  // explicit Watch Video gets a new key so the server can recover old attempts.
  const key = "video-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + "-" + Math.random().toString(36).slice(2);
  return startQaSpinVideo(session, key);
}

export async function completeQaVideo(session: AuthSession, attemptId: string): Promise<QaSpinStatus> {
  // No device-local quota or entitlement; retries return server state and do
  // not increment any secondary counter.
  return completeQaSpinVideo(session, attemptId);
}

export function cancelQaVideo(session: AuthSession, attemptId: string) {
  return cancelQaSpinVideo(session, attemptId);
}
