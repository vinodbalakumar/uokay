import type { CallMode, UserProfile } from "@uokay/contracts";

/** Client-side affordance only; the call API remains responsible for final eligibility. */
export function canStartProfileCall(profile: UserProfile, mode: CallMode): boolean {
  if (!profile.online || profile.presence !== "AVAILABLE") return false;
  return mode === "AUDIO" ? profile.audioCallsEnabled : profile.videoCallsEnabled;
}

/** Keeps server ranking intact inside available and non-available groups. */
export function prioritizeAvailableProfiles(profiles: readonly UserProfile[]): UserProfile[] {
  return [
    ...profiles.filter(profile => profile.online && profile.presence === "AVAILABLE"),
    ...profiles.filter(profile => !(profile.online && profile.presence === "AVAILABLE")),
  ];
}

export function connectColumnCount(width: number, height: number): 1 | 2 {
  return width >= 720 && width / Math.max(1, height) < 1.9 ? 2 : 1;
}

/** Compact portrait dimensions for horizontal Connect cards. */
export function connectProfilePhotoSize(width: number, height: number): { width: number; height: number } {
  const columns = connectColumnCount(width, height);
  const cardWidth = columns === 2
    ? (Math.min(width, 980) - 46) / 2
    : Math.max(0, Math.min(width, 680) - 32);
  const photoWidth = Math.max(92, Math.min(126, Math.round(cardWidth * 0.33)));
  return { width: photoWidth, height: Math.max(124, Math.min(164, Math.round(photoWidth * 1.3))) };
}

/** Only display a city when the member opted into sharing it and supplied a value. */
export function connectProfileLocation(showLocation: boolean, locationName: string | null | undefined): string | null {
  const trimmed = locationName?.trim();
  return showLocation && trimmed ? trimmed : null;
}

export function connectProfileStatus(profile: Pick<UserProfile, "online" | "presence" | "busyCallEstimate">): string {
  if (profile.presence === "AVAILABLE") return profile.online ? "Online" : "Offline";
  if (profile.presence === "BUSY") {
    const estimate = profile.busyCallEstimate;
    if (estimate?.approximate === true && estimate.variable === true && Number.isFinite(estimate.lowerMinutes) && Number.isFinite(estimate.upperMinutes) && estimate.lowerMinutes >= 0 && estimate.upperMinutes > estimate.lowerMinutes) {
      return `Busy · about ${estimate.lowerMinutes}–${estimate.upperMinutes} min`;
    }
    return "Busy";
  }
  if (profile.presence === "AWAY") return "Away";
  if (profile.presence === "DO_NOT_DISTURB") return "Do not disturb";
  if (profile.presence === "OFFLINE") return "Offline";
  return "Status unavailable";
}


export function publicProfileAvailability(profile: UserProfile, fresh = true, blocked = false) {
  if (blocked) return { label: "Blocked", presence: "UNKNOWN" as const };
  if (!fresh) return { label: "Status unavailable", presence: "UNKNOWN" as const };
  return { label: connectProfileStatus(profile), presence: profile.presence === "AVAILABLE" && !profile.online ? "OFFLINE" as const : profile.presence };
}
export function publicProfileCallEnabled(profile: UserProfile, mode: CallMode, callerModes: readonly CallMode[], busy: boolean, fresh = true, blocked = false) {
  return fresh && !blocked && !busy && callerModes.includes(mode) && canStartProfileCall(profile, mode);
}
