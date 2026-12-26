import type { QaSpinStatus, SpinStatus } from "@uokay/contracts";

/** One synchronous UI gate per playback. Only the native end event may start
 * completion; failed network responses can retry the very same attempt. */
export type QaVideoPhase = "idle" | "starting" | "playing" | "completing" | "completionFailed" | "cancelling";
export type QaVideoEvent = "start" | "started" | "startFailed" | "ended" | "retryCompletion" | "completionFailed" | "cancel" | "settled";
export function nextQaVideoPhase(phase: QaVideoPhase, event: QaVideoEvent): QaVideoPhase {
  if (phase === "idle" && event === "start") return "starting";
  if (phase === "starting" && event === "started") return "playing";
  if (phase === "starting" && event === "startFailed") return "idle";
  if (phase === "playing" && event === "ended") return "completing";
  if (phase === "completionFailed" && event === "retryCompletion") return "completing";
  if (phase === "completing" && event === "completionFailed") return "completionFailed";
  if ((phase === "playing" || phase === "completionFailed") && event === "cancel") return "cancelling";
  if ((phase === "completing" || phase === "cancelling") && event === "settled") return "idle";
  return phase;
}

export function qaSpinReadyCounts(server: QaSpinStatus | null, dailyEligible: boolean, regularVideoSpins: number, usePrivateQa: boolean) {
  // Unknown QA state is unavailable, never invented as a full quota or fake
  // balance. The backend is the only source for view counts and entitlements.
  const known = usePrivateQa && server?.testOnly === true;
  const qaRemaining = known ? Math.max(0, Math.min(10, server.sampleViewsRemaining)) : null;
  const qaSpins = known ? Math.max(0, server.availableTestSpins) : 0;
  const regularSpins = Number(dailyEligible) + Math.max(0, regularVideoSpins);
  return { qaRemaining, qaCompleted: qaRemaining === null ? null : 10 - qaRemaining, qaSpins, regularSpins, totalReady: regularSpins + qaSpins };
}

/** A completion is a historical event, not evidence that an entitlement is still unspent.
 * Only a current server count, with no pending/ambiguous claim, may advertise readiness. */
export function qaVideoReadyMessage(server: QaSpinStatus | null, completed: boolean, uncertain: boolean): string {
  if (!completed || uncertain || server?.testOnly !== true || !Number.isSafeInteger(server.availableTestSpins) || server.availableTestSpins <= 0) return "";
  const count = server.availableTestSpins;
  return count === 1 ? "1 simulation video spin ready." : `${count} simulation video spins ready.`;
}

export type QaVideoMediaState = "checking" | "ready" | "unavailable";
export type QaVideoAvailability = "checking" | "ready" | "unavailable" | "limit";
export function qaVideoAvailability(server: QaSpinStatus | null, statusError: boolean, media: QaVideoMediaState): QaVideoAvailability {
  if (statusError) return "unavailable";
  if (!server) return "checking";
  if (server.testOnly !== true || !Number.isInteger(server.sampleViewsRemaining) || server.sampleViewsRemaining < 0 || server.sampleViewsRemaining > 10) return "unavailable";
  if (server.sampleViewsRemaining === 0) return "limit";
  if (media === "unavailable") return "unavailable";
  return media === "ready" ? "ready" : "checking";
}

export type NextSpinAction = "retry-regular" | "DAILY_FREE" | "REWARDED_AD" | "qa-video" | null;
/** Recover an ambiguous receipt before creating another claim. Daily free then
 * verified video then explicitly enabled nonredeemable QA video is deterministic. */
export function nextSpinAction(input: {
  pendingRegular: boolean; pendingQa: boolean; qaKnown: boolean;
  dailyEligible: boolean; regularVideoSpins: number; qaSpins: number;
}): NextSpinAction {
  if (input.pendingRegular) return "retry-regular";
  if (input.pendingQa) return input.qaKnown ? "qa-video" : null;
  if (input.dailyEligible) return "DAILY_FREE";
  if (input.regularVideoSpins > 0) return "REWARDED_AD";
  if (input.qaKnown && input.qaSpins > 0) return "qa-video";
  return null;
}

/** Match a server receipt only to the exact configured wheel version/segment.
 * Legacy A-D receipts or changed configs must never target an invented prize. */
export function configuredQaWheelTarget(result: QaSpinStatus["result"], status: SpinStatus | null) {
  if (!result || !("rewardId" in result) || result.awardIssued !== false ||
      !status || result.configurationVersion !== status.configurationVersion ||
      !status.rewards.some(reward=>reward.id===result.rewardId && reward.credits===result.credits)) return null;
  return {id:result.id,rewardId:result.rewardId,credits:result.credits};
}
