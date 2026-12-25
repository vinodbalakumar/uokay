import type { CallMode, CreatorDiscoveryProfile } from "@uokay/contracts";

export type CreatorDiscoveryFilter = "ALL" | "LIVE" | "AVAILABLE" | "FOLLOWING";

/** Search the already-authorized public directory; no synthetic profiles or private fields. */
export function filterCreatorDirectory(profiles: readonly CreatorDiscoveryProfile[], filter: CreatorDiscoveryFilter, query: string): CreatorDiscoveryProfile[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return profiles.filter(profile => {
    if (filter === "LIVE" && !profile.liveRoom) return false;
    if (filter === "AVAILABLE" && profile.presence !== "AVAILABLE") return false;
    if (filter === "FOLLOWING" && !profile.isFollowing) return false;
    const searchable = [profile.displayName, ...profile.languages, ...(profile.showLocation && profile.locationName ? [profile.locationName] : [])].join(" ").toLocaleLowerCase();
    return terms.every(term => searchable.includes(term));
  });
}

/** Availability is taken from the server, not a photo, creator badge, or broadcast state. */
export function creatorCallModes(profile: CreatorDiscoveryProfile): CallMode[] {
  if (profile.presence !== "AVAILABLE") return [];
  return [
    ...(profile.audioCallsEnabled ? ["AUDIO" as const] : []),
    ...(profile.videoCallsEnabled ? ["VIDEO" as const] : []),
  ];
}
