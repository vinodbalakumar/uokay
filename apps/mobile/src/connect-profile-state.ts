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
