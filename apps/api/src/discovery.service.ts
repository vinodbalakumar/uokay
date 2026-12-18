import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { UserProfile } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { toUserProfile } from "./users.js";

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

@Injectable()
export class DiscoveryService {
  constructor(private readonly prisma: PrismaService) {}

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
