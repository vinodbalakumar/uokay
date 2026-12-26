import { ForbiddenException, Inject, Injectable, Optional, ServiceUnavailableException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { NearbyDiscoveryResponse, NearbyMatchScope, UserProfile } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { toUserProfile } from "./users.js";
import { VERIFIED_PREMIUM_DISCOVERY,premiumCapability,rankSmartMatches,rankEligibleBoosts,mutuallyPreferred,type PremiumDiscoveryAdapter } from "./premium-discovery-policy.js";

const PRESENCE_TTL_MS = 5 * 60 * 1000;
const MAX_DISCOVERY_WINDOW = 500;
const ENGAGED_CALL_STATUSES = ["QUEUED", "RINGING", "ACTIVE"] as const;
const PRESENCE_PRIORITY: Record<UserProfile["presence"], number> = {
  AVAILABLE: 0,
  BUSY: 1,
  DO_NOT_DISTURB: 2,
  AWAY: 3,
  OFFLINE: 4,
  UNKNOWN: 5,
};

function sortByPresence(profiles: UserProfile[]): UserProfile[] {
  return [...profiles].sort((left, right) => PRESENCE_PRIORITY[left.presence] - PRESENCE_PRIORITY[right.presence]);
}

function adultBirthdateCutoff(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
}

function instantCallPresenceFilter(now = new Date()): Prisma.UserWhereInput {
  return {
    OR: [
      { presencePreference: "ONLINE" },
      { presencePreference: "AWAY", OR: [
        { presencePreferenceStartsAt: { gt: now } },
        { presencePreferenceExpiresAt: { lte: now } },
      ] },
    ],
  };
}

function preferredTargetGender(viewer: { gender: string | null; discoveryPreference: string | null } | null) {
  if (viewer?.discoveryPreference === "WOMEN") return "FEMALE" as const;
  if (viewer?.discoveryPreference === "MEN") return "MALE" as const;
  if (viewer?.discoveryPreference === "EVERYONE") return undefined;
  if (viewer?.gender === "MALE") return "FEMALE" as const;
  if (viewer?.gender === "FEMALE") return "MALE" as const;
  return undefined;
}

type ApproximateLocality = {
  locationCity: string | null;
  locationState: string | null;
  locationCountryCode: string | null;
};

function normalizeLocality(value: string | null | undefined): string | null {
  const normalized = value?.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
  return normalized || null;
}

function nearbyScope(viewer: ApproximateLocality, candidate: ApproximateLocality): NearbyMatchScope | null {
  const viewerCountry = viewer.locationCountryCode?.trim().toUpperCase();
  const candidateCountry = candidate.locationCountryCode?.trim().toUpperCase();
  if (!viewerCountry || viewerCountry !== candidateCountry) return null;

  const viewerCity = normalizeLocality(viewer.locationCity);
  const candidateCity = normalizeLocality(candidate.locationCity);
  const viewerState = normalizeLocality(viewer.locationState);
  const candidateState = normalizeLocality(candidate.locationState);
  if (viewerCity && viewerCity === candidateCity && !(viewerState && candidateState && viewerState !== candidateState)) return "CITY";
  if (viewerState && viewerState === candidateState) return "STATE";
  return null;
}

@Injectable()
export class DiscoveryService {
  constructor(private readonly prisma: PrismaService,
    @Optional() @Inject(VERIFIED_PREMIUM_DISCOVERY) private readonly premium?:PremiumDiscoveryAdapter) {}

  async premiumStatus(userId:string) {
    const viewerEligible=this.premium&&await this.prisma.user.findFirst({where:{id:userId,status:"ACTIVE",isDevelopmentSeed:false,onboardingCompleted:true,acceptedPrivacyAt:{not:null},dateOfBirth:{lte:adultBirthdateCutoff()}},select:{id:true}});
    const adapter=viewerEligible?this.premium:undefined;
    const [profileBoost,smartMatch]=await Promise.all([premiumCapability(adapter,userId,"PROFILE_BOOST"),premiumCapability(adapter,userId,"SMART_MATCH")]);
    return {profileBoost,smartMatch};
  }

  /** Separate read-only route; base discovery and regular matching stay unchanged. */
  async smartMatch(userId:string,limit:number){
    const capability=await this.premiumStatus(userId);
    if(!capability.smartMatch.available)throw new ServiceUnavailableException({code:"SMART_MATCH_UNAVAILABLE",message:"Smart Match is not available."});
    if(!capability.smartMatch.entitledUntil)throw new ForbiddenException({code:"SMART_MATCH_ENTITLEMENT_REQUIRED",message:"Smart Match requires a verified entitlement."});
    const eligible=await this.eligiblePremiumCandidates(userId);
    return eligible?rankSmartMatches(eligible.viewer,eligible.candidates,limit):[];
  }

  /** Only an explicitly prepared premium-aware surface may render this labeled response. */
  async boostedDiscovery(userId:string,limit:number){
    const capability=await this.premiumStatus(userId);
    if(!capability.profileBoost.available||!this.premium)throw new ServiceUnavailableException({code:"PROFILE_BOOST_UNAVAILABLE",message:"Profile Boost is not available."});
    const eligible=await this.eligiblePremiumCandidates(userId);
    if(!eligible)return [];
    const candidates=eligible.candidates.filter(entry=>mutuallyPreferred(eligible.viewer,entry.preferences)&&entry.profile.languages.some(language=>eligible.viewer.languages.includes(language))).map(entry=>entry.profile);
    try{
      const grants=await this.premium.getBoostGrants(candidates.map(profile=>profile.id));
      return rankEligibleBoosts(candidates,grants).slice(0,Math.min(Math.max(limit,1),25));
    }catch{return rankEligibleBoosts(candidates,[]).slice(0,Math.min(Math.max(limit,1),25));}
  }

  private async eligiblePremiumCandidates(userId:string){
    if(!this.premium)return null;
    const viewer=await this.prisma.user.findFirst({where:{id:userId,status:"ACTIVE",isDevelopmentSeed:false,onboardingCompleted:true,acceptedPrivacyAt:{not:null},dateOfBirth:{lte:adultBirthdateCutoff()}},select:{gender:true,discoveryPreference:true,languages:true,interests:true}});
    if(!viewer?.languages.length)return null;
    // Start with the existing block/age/presence/call preference-aware real discovery path.
    const profiles=await this.recommended(userId,100,{languages:viewer.languages});
    const ids=profiles.filter(profile=>profile.presence==="AVAILABLE"&&profile.online).map(profile=>profile.id);
    if(!ids.length)return {viewer,candidates:[]};
    // Revalidate server-side, exclude QA seeds, require privacy consent and mutual preference.
    const relationships=await this.prisma.userBlock.findMany({where:{OR:[{blockerId:userId},{blockedId:userId}]},select:{blockerId:true,blockedId:true}});
    const blocked=new Set(relationships.flatMap(relation=>[relation.blockerId,relation.blockedId]));blocked.add(userId);
    const rows=await this.prisma.user.findMany({
      where:{id:{in:ids.filter(id=>!blocked.has(id))},status:"ACTIVE",isDevelopmentSeed:false,onboardingCompleted:true,acceptedPrivacyAt:{not:null},dateOfBirth:{lte:adultBirthdateCutoff()},lastSeenAt:{gt:new Date(Date.now()-PRESENCE_TTL_MS)},...instantCallPresenceFilter(),AND:[{OR:[{audioCallsEnabled:true},{videoCallsEnabled:true}]}],initiatedCalls:{none:{status:{in:[...ENGAGED_CALL_STATUSES]}}},receivedCalls:{none:{status:{in:[...ENGAGED_CALL_STATUSES]}}}},
      select:{id:true,gender:true,discoveryPreference:true,languages:true,interests:true,audioCallsEnabled:true,videoCallsEnabled:true}
    });
    const current=new Map(rows.map(row=>[row.id,row]));
    return {viewer,candidates:profiles.flatMap(profile=>{const preferences=current.get(profile.id);return preferences?[{profile:{...profile,languages:preferences.languages,interests:preferences.interests,audioCallsEnabled:preferences.audioCallsEnabled,videoCallsEnabled:preferences.videoCallsEnabled},preferences}]:[];})};
  }

  async nearby(
    userId: string,
    limit: number,
    offset: number,
    filters: { languages?: string[]; topics?: string[] } = {},
  ): Promise<NearbyDiscoveryResponse> {
    const viewer = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        gender: true,
        discoveryPreference: true,
        languages: true,
        autoLocationEnabled: true,
        showLocation: true,
        locationCity: true,
        locationState: true,
        locationCountryCode: true,
        locationSource: true,
        locationIsApproximate: true,
      },
    });
    const empty = (status: NearbyDiscoveryResponse["status"], languageFallback: UserProfile[] = []): NearbyDiscoveryResponse => ({
      status,
      matches: [],
      languageFallback,
    });
    const languageFilters = filters.languages?.length ? filters.languages : (viewer?.languages ?? []);
    const languageFallback = async () => languageFilters.length
      ? this.recommended(userId, Math.min(Math.max(offset + limit, 1), MAX_DISCOVERY_WINDOW), { ...filters, languages: languageFilters })
      : [];

    if (!viewer?.autoLocationEnabled || !viewer.showLocation) {
      return empty("LOCATION_SHARING_DISABLED", await languageFallback());
    }
    if (viewer.locationSource !== "DEVICE_GPS" || viewer.locationIsApproximate !== true ||
        !viewer.locationCountryCode?.trim() || (!viewer.locationCity?.trim() && !viewer.locationState?.trim())) {
      return empty("GPS_LOCATION_UNAVAILABLE", await languageFallback());
    }
    if (viewer.gender === "OTHER" && !viewer.discoveryPreference) return empty("NO_MATCHES");

    const boundedLimit = Math.min(Math.max(limit, 1), 25);
    const boundedOffset = Math.min(Math.max(offset, 0), MAX_DISCOVERY_WINDOW - boundedLimit);
    const targetGender = preferredTargetGender(viewer);
    const availableSince = new Date(Date.now() - PRESENCE_TTL_MS);
    const relationships = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const excludedIds = new Set<string>([userId]);
    for (const relation of relationships) {
      excludedIds.add(relation.blockerId);
      excludedIds.add(relation.blockedId);
    }
    const localityClauses: Prisma.UserWhereInput[] = [];
    if (viewer.locationCity?.trim()) localityClauses.push({ locationCity: { equals: viewer.locationCity.trim(), mode: "insensitive" } });
    if (viewer.locationState?.trim()) localityClauses.push({ locationState: { equals: viewer.locationState.trim(), mode: "insensitive" } });
    const candidates = await this.prisma.user.findMany({
      where: {
        id: { notIn: [...excludedIds] },
        status: "ACTIVE",
        ...instantCallPresenceFilter(),
        dateOfBirth: { lte: adultBirthdateCutoff() },
        lastSeenAt: { gt: availableSince },
        AND: [{ OR: [{ audioCallsEnabled: true }, { videoCallsEnabled: true }] }],
        ...(targetGender ? { gender: targetGender } : {}),
        ...(filters.languages?.length ? { languages: { hasSome: filters.languages } } : {}),
        ...(filters.topics?.length ? { interests: { hasSome: filters.topics } } : {}),
        autoLocationEnabled: true,
        showLocation: true,
        locationSource: "DEVICE_GPS",
        locationIsApproximate: true,
        locationCountryCode: { equals: viewer.locationCountryCode.trim(), mode: "insensitive" },
        OR: localityClauses,
      },
      orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
      take: MAX_DISCOVERY_WINDOW,
      select: {
        id: true, dateOfBirth: true, nickname: true, avatarUrl: true, bio: true, languages: true, celebrityApproved: true,
        interests: true, lastSeenAt: true, offlineSinceAt: true, callAvailability: true, gender: true,
        audioCallsEnabled: true, videoCallsEnabled: true, defaultAvatarId: true, presencePreference: true,
        presencePreferenceStartsAt: true, presencePreferenceExpiresAt: true, locationName: true,
        autoLocationEnabled: true, showLocation: true, locationCity: true, locationState: true,
        locationCountry: true, locationCountryCode: true, locationSource: true, locationIsApproximate: true,
        locationDetectedAt: true, locationUpdatedAt: true,
        initiatedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
        receivedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
        defaultAvatar: { select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true } },
      },
    });
    const matches = candidates.flatMap((candidate) => {
      const matchScope = nearbyScope(viewer, candidate);
      return matchScope ? [{ profile: toUserProfile(candidate), matchScope }] : [];
    }).sort((left, right) => {
      const scopePriority = (scope: NearbyMatchScope) => scope === "CITY" ? 0 : 1;
      return scopePriority(left.matchScope) - scopePriority(right.matchScope) ||
        PRESENCE_PRIORITY[left.profile.presence] - PRESENCE_PRIORITY[right.profile.presence];
    });
    if (matches.length) {
      return { status: "READY", matches: matches.slice(boundedOffset, boundedOffset + boundedLimit), languageFallback: [] };
    }
    return empty("NO_MATCHES", await languageFallback());
  }

  async recommended(
    userId: string,
    limit: number,
    filters: { languages?: string[]; topics?: string[] } = {},
  ): Promise<UserProfile[]> {
    const boundedLimit = Math.min(Math.max(limit, 1), MAX_DISCOVERY_WINDOW);
    const viewer = await this.prisma.user.findUnique({ where: { id: userId }, select: { gender: true, discoveryPreference: true } });
    // Existing accounts without the V2 preference retain legacy discovery. New
    // Other-gender registrations must explicitly choose a discovery preference.
    if (viewer?.gender === "OTHER" && !viewer.discoveryPreference) return [];
    const targetGender = preferredTargetGender(viewer);
    const availableSince = new Date(Date.now() - PRESENCE_TTL_MS);
    const relationships = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const excludedIds = new Set<string>([userId]);
    for (const relation of relationships) {
      excludedIds.add(relation.blockerId);
      excludedIds.add(relation.blockedId);
    }
    const eligibleWhere: Prisma.UserWhereInput = {
      id: { notIn: [...excludedIds] },
      status: "ACTIVE",
      ...instantCallPresenceFilter(),
      dateOfBirth: { lte: adultBirthdateCutoff() },
      lastSeenAt: { gt: availableSince },
      // Online discovery is for instant-call candidates. Keep profiles with
      // both modes disabled out of the result, while offlineFallback remains
      // available for profile browsing with call actions disabled.
      AND: [{ OR: [{ audioCallsEnabled: true }, { videoCallsEnabled: true }] }],
      ...(targetGender ? { gender: targetGender } : {}),
      ...(filters.languages?.length ? { languages: { hasSome: filters.languages } } : {}),
      ...(filters.topics?.length ? { interests: { hasSome: filters.topics } } : {}),
    };
    const orderBy: Prisma.UserOrderByWithRelationInput[] = [{ lastSeenAt: "desc" }, { createdAt: "desc" }];
    const include: Prisma.UserInclude = {
      initiatedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
      receivedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
      defaultAvatar: { select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true } },
    };

    // Query call-free accounts first, so recent BUSY profiles cannot consume
    // the database limit and hide AVAILABLE profiles with an older heartbeat.
    const availableUsers = await this.prisma.user.findMany({
      where: {
        ...eligibleWhere,
        initiatedCalls: { none: { status: { in: [...ENGAGED_CALL_STATUSES] } } },
        receivedCalls: { none: { status: { in: [...ENGAGED_CALL_STATUSES] } } },
      },
      orderBy,
      take: boundedLimit,
      include,
    });
    const availableProfiles = availableUsers.map((user) => toUserProfile(user));
    if (availableProfiles.length >= boundedLimit) return sortByPresence(availableProfiles).slice(0, boundedLimit);

    const availableIds = new Set(availableProfiles.map((profile) => profile.id));
    const busyUsers = await this.prisma.user.findMany({
      where: {
        ...eligibleWhere,
        id: { notIn: [...excludedIds, ...availableIds] },
        OR: [
          { initiatedCalls: { some: { status: { in: [...ENGAGED_CALL_STATUSES] } } } },
          { receivedCalls: { some: { status: { in: [...ENGAGED_CALL_STATUSES] } } } },
        ],
      },
      orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
      take: boundedLimit - availableProfiles.length,
      include,
    });
    const uniqueProfiles = new Map(availableProfiles.map((profile) => [profile.id, profile]));
    for (const user of busyUsers) {
      const profile = toUserProfile(user);
      if (!uniqueProfiles.has(profile.id)) uniqueProfiles.set(profile.id, profile);
    }
    return sortByPresence([...uniqueProfiles.values()]).slice(0, boundedLimit);
  }

  async offlineFallback(
    userId: string,
    limit: number,
    filters: { languages?: string[]; topics?: string[] } = {},
  ): Promise<UserProfile[]> {
    const viewer = await this.prisma.user.findUnique({ where: { id: userId }, select: { gender: true, discoveryPreference: true } });
    if (viewer?.gender === "OTHER" && !viewer.discoveryPreference) return [];
    const targetGender = preferredTargetGender(viewer);
    const offlineSince = new Date(Date.now() - PRESENCE_TTL_MS);
    const relationships = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const excludedIds = new Set<string>([userId]);
    for (const relation of relationships) {
      excludedIds.add(relation.blockerId);
      excludedIds.add(relation.blockedId);
    }
    const users = await this.prisma.user.findMany({
      where: {
        id: { notIn: [...excludedIds] },
        status: "ACTIVE",
        dateOfBirth: { lte: adultBirthdateCutoff() },
        OR: [
          { offlineSinceAt: { not: null } },
          { lastSeenAt: null },
          { lastSeenAt: { lte: offlineSince } },
        ],
        AND: [
          { initiatedCalls: { none: { status: { in: [...ENGAGED_CALL_STATUSES] } } } },
          { receivedCalls: { none: { status: { in: [...ENGAGED_CALL_STATUSES] } } } },
        ],
        ...(targetGender ? { gender: targetGender } : {}),
        ...(filters.languages?.length ? { languages: { hasSome: filters.languages } } : {}),
        ...(filters.topics?.length ? { interests: { hasSome: filters.topics } } : {}),
      },
      orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
      take: Math.min(Math.max(limit, 1), MAX_DISCOVERY_WINDOW),
      include: {
        initiatedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
        receivedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
        defaultAvatar: { select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true } },
      },
    });
    return users.map((user) => ({
      ...toUserProfile(user),
      online: false,
      callAvailability: null,
      audioCallsEnabled: false,
      videoCallsEnabled: false,
    }));
  }

  async discoverable(
    userId: string,
    limit: number,
    filters: { languages?: string[]; topics?: string[] } = {},
    offset = 0,
  ): Promise<UserProfile[]> {
    const boundedLimit = Math.min(Math.max(limit, 1), 25);
    const boundedOffset = Math.min(Math.max(offset, 0), MAX_DISCOVERY_WINDOW - boundedLimit);
    const windowEnd = boundedOffset + boundedLimit;
    const viewer = await this.prisma.user.findUnique({ where: { id: userId }, select: { languages: true } });
    const preferredLanguages = filters.languages?.length ? filters.languages : (viewer?.languages ?? []);
    const languageFilters = { ...filters, ...(preferredLanguages.length ? { languages: preferredLanguages } : {}) };
    const onlineFirst = await this.recommended(userId, windowEnd, languageFilters);
    if (onlineFirst.length >= windowEnd) return sortByPresence(onlineFirst).slice(boundedOffset, windowEnd);

    const included = new Set(onlineFirst.map(profile => profile.id));
    const results = [...onlineFirst];
    if (!filters.languages?.length && preferredLanguages.length && results.length < windowEnd) {
      const broaderOnline = await this.recommended(userId, windowEnd, filters);
      for (const profile of broaderOnline) {
        if (!included.has(profile.id) && results.length < windowEnd) { included.add(profile.id); results.push(profile); }
      }
    }
    if (results.length < windowEnd) {
      const offline = await this.offlineFallback(userId, windowEnd, languageFilters);
      for (const profile of offline) {
        if (!included.has(profile.id) && results.length < windowEnd) { included.add(profile.id); results.push(profile); }
      }
    }
    if (!filters.languages?.length && preferredLanguages.length && results.length < windowEnd) {
      const broaderOffline = await this.offlineFallback(userId, windowEnd, filters);
      for (const profile of broaderOffline) {
        if (!included.has(profile.id) && results.length < windowEnd) { included.add(profile.id); results.push(profile); }
      }
    }
    return sortByPresence(results).slice(boundedOffset, windowEnd);
  }
}
