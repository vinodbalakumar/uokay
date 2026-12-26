import type { CallMode, CreatorDiscoveryProfile, LiveRoomSummary } from "@uokay/contracts";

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

/** Old server and hidden or malformed country values share the unavailable bucket. */
export function creatorCountry(profile:Pick<CreatorDiscoveryProfile,"publicCountryCode"|"showLocation">):string {
  return profile.showLocation===true&&typeof profile.publicCountryCode==="string"&&/^[A-Z]{2}$/.test(profile.publicCountryCode)?profile.publicCountryCode:"unknown";
}
export function filterCreatorCountry(profiles:readonly CreatorDiscoveryProfile[],country:string):CreatorDiscoveryProfile[]{
  return country==="all"?[...profiles]:profiles.filter(profile=>creatorCountry(profile)===country);
}

/** Category isolation even if an older/misbehaving server returns unfiltered rows. */
export function connectRoomRows(rooms:readonly LiveRoomSummary[],language="all"):LiveRoomSummary[]{
  return rooms.filter(row=>row.category==="CONNECT_ROOMS"&&row.status==="LIVE"&&(language==="all"||row.language===language));
}
export function directoryResponseCurrent(request:{scope:number;sequence:number;token:string},current:{scope:number;sequence:number;token:string}):boolean{
  return request.scope===current.scope&&request.sequence===current.sequence&&request.token===current.token;
}
