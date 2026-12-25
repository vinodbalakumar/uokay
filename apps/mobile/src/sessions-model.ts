import type { CallHistoryItem, CallMode, UserProfile } from "@uokay/contracts";

export type CallHistorySection = { title: string; data: CallHistoryItem[] };
export type ContextMenuPosition = { top: number; right: number };

export function groupCallHistoryByDate(items: CallHistoryItem[], now = new Date()): CallHistorySection[] {
  const groups = new Map<string, CallHistoryItem[]>();
  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayDate = new Date(todayDate);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const today = todayDate.getTime();
  const yesterday = yesterdayDate.getTime();
  for (const item of items) {
    const time = Date.parse(item.createdAt);
    if (Number.isNaN(time)) continue;
    const date = new Date(time);
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const title = day === today ? "Today" : day === yesterday ? "Yesterday" : date.toLocaleDateString(undefined, { month: "long", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
    groups.set(title, [...(groups.get(title) ?? []), item]);
  }
  return [...groups].map(([title, data]) => ({ title, data }));
}

export function canStartCall(profile: UserProfile | null | undefined, mode: CallMode, requestSucceeded = true): boolean {
  return Boolean(requestSucceeded && profile?.presence === "AVAILABLE" && profile.online && (mode === "AUDIO" ? profile.audioCallsEnabled : profile.videoCallsEnabled));
}

/** An availability label is not a message from the other person. Do not show it for stale or unusable presence. */
export function favouriteReadyToTalk(profile: UserProfile, usableMode: boolean, changing: boolean, active: boolean, loadedAt: number | null, now = Date.now()): boolean {
  return Boolean(active && usableMode && !changing && profile.online && profile.presence === "AVAILABLE" &&
    loadedAt !== null && Number.isFinite(loadedAt) && now >= loadedAt && now - loadedAt <= 45_000);
}

export function formatConnectedDuration(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

export function contextMenuPosition(anchorX: number, anchorY: number, screenWidth: number, screenHeight: number, menuWidth = 218, menuHeight = 190): ContextMenuPosition {
  const margin = 12;
  const left = Math.max(margin, Math.min(anchorX - menuWidth, screenWidth - menuWidth - margin));
  return {
    top: Math.max(margin, Math.min(anchorY, screenHeight - menuHeight - margin)),
    right: screenWidth - left - menuWidth,
  };
}

export function callStatusLabel(status: string): string {
  return ({ QUEUED: "Queued", RINGING: "Ringing", ACTIVE: "Accepted", ENDED: "Completed", CANCELLED: "Cancelled", DECLINED: "Declined", MISSED: "Missed", FAILED: "Failed" } as Record<string, string>)[status] ?? "Call";
}
