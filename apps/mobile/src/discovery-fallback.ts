import type { UserProfile } from "@uokay/contracts";

/** Preserve real, previously fetched people as safe cached suggestions with unavailable presence. */
export function asOfflineProfiles(profiles: UserProfile[]): UserProfile[] {
  return [...new Map(profiles.map((profile) => [profile.id, profile])).values()].map((profile) => ({
    ...profile,
    online: false,
    presence: "UNKNOWN" as const,
    callAvailability: null,
    audioCallsEnabled: false,
    videoCallsEnabled: false,
  }));
}
