import { describe, expect, it, jest } from "@jest/globals";
import { DiscoveryService } from "./discovery.service.js";

describe("DiscoveryService", () => {
  it("returns only consented same-city/state GPS matches, ranked by locality, without private location fields", async () => {
    const candidateQueries: unknown[] = [];
    const base = (id: string, city: string, state: string | null) => ({
      id,
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      nickname: id,
      avatarUrl: null,
      bio: null,
      languages: ["Telugu"],
      interests: ["Music"],
      lastSeenAt: new Date(),
      offlineSinceAt: null,
      callAvailability: "AUDIO",
      gender: "FEMALE",
      audioCallsEnabled: true,
      videoCallsEnabled: false,
      defaultAvatarId: null,
      defaultAvatar: null,
      initiatedCalls: [],
      receivedCalls: [],
      locationCity: city,
      locationState: state,
      locationCountryCode: "US",
      locationSource: "DEVICE_GPS",
      locationIsApproximate: true,
      autoLocationEnabled: true,
      showLocation: true,
    });
    const service = new DiscoveryService({
      user: {
        findUnique: async () => ({
          gender: "MALE", discoveryPreference: "WOMEN", languages: ["Telugu"],
          autoLocationEnabled: true, showLocation: true,
          locationCity: "Austin", locationState: "Texas", locationCountryCode: "US",
          locationSource: "DEVICE_GPS", locationIsApproximate: true,
        }),
        findMany: async (args: unknown) => {
          candidateQueries.push(args);
          return [base("state-match", "Dallas", "Texas"), base("city-match", "aUsTiN", "TEXAS"), base("other-state-city", "Austin", "Oklahoma")];
        },
      },
      userBlock: { findMany: async () => [{ blockerId: "blocked-viewer", blockedId: "viewer" }] },
    } as never);

    const result = await service.nearby("viewer", 10, 0);

    expect(result.status).toBe("READY");
    expect(result.matches.map(({ profile, matchScope }) => [profile.id, matchScope])).toEqual([
      ["city-match", "CITY"], ["state-match", "STATE"],
    ]);
    expect(result.languageFallback).toEqual([]);
    const query = candidateQueries[0] as { where: Record<string, unknown>; select: Record<string, unknown> };
    expect(query.where).toMatchObject({
      id: { notIn: ["viewer", "blocked-viewer"] },
      status: "ACTIVE",
      dateOfBirth: { lte: expect.any(Date) },
      lastSeenAt: { gt: expect.any(Date) },
      gender: "FEMALE",
      autoLocationEnabled: true,
      showLocation: true,
      locationSource: "DEVICE_GPS",
      locationIsApproximate: true,
      locationCountryCode: { equals: "US", mode: "insensitive" },
    });
    expect(query.where.lastSeenAt).toEqual({ gt: expect.any(Date) });
    expect(query.select.locationCity).toBe(true);
    expect("latitude" in query.select).toBe(false);
    expect("longitude" in query.select).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(/locationCountryCode|locationSource|locationCity|latitude|longitude|distance/i);
  });

  it("keeps language recommendations separate when no same-city/state candidates exist", async () => {
    const service = new DiscoveryService({
      user: {
        findUnique: async () => ({
          gender: "MALE", discoveryPreference: "EVERYONE", languages: ["Hindi"],
          autoLocationEnabled: true, showLocation: true,
          locationCity: "Austin", locationState: "Texas", locationCountryCode: "US",
          locationSource: "DEVICE_GPS", locationIsApproximate: true,
        }),
        findMany: async () => [],
      },
      userBlock: { findMany: async () => [] },
    } as never);
    const fallback = [{ id: "language-only", presence: "AVAILABLE" }] as never;
    const recommendation = jest.fn(async (_userId: string, _limit: number, _filters: { languages?: string[]; topics?: string[] } = {}) => fallback);
    service.recommended = recommendation;

    const result = await service.nearby("viewer", 10, 0);

    expect(result).toEqual({ status: "NO_MATCHES", matches: [], languageFallback: fallback });
    expect(recommendation).toHaveBeenCalledWith("viewer", 10, { languages: ["Hindi"] });
  });

  it("does not infer nearby matches from country-only data or disabled location sharing", async () => {
    const findMany = jest.fn(async () => { throw new Error("must not query candidates"); });
    const disabled = new DiscoveryService({
      user: { findUnique: async () => ({ autoLocationEnabled: true, showLocation: false, languages: [] }), findMany },
    } as never);
    const result = await disabled.nearby("viewer", 10, 0);
    expect(result).toEqual({ status: "LOCATION_SHARING_DISABLED", matches: [], languageFallback: [] });
    expect(findMany).not.toHaveBeenCalled();

    const countryOnly = await (new DiscoveryService({
      user: { findUnique: async () => ({
        gender: "MALE", discoveryPreference: "EVERYONE", languages: [], autoLocationEnabled: true,
        showLocation: true, locationCity: null, locationState: null, locationCountryCode: "US",
        locationSource: "DEVICE_GPS", locationIsApproximate: true,
      }) },
    } as never)).nearby("viewer", 10, 0);
    expect(countryOnly).toEqual({ status: "GPS_LOCATION_UNAVAILABLE", matches: [], languageFallback: [] });
  });

  it("returns a deterministic window from a bounded online-first discovery result", async () => {
    const service = new DiscoveryService({
      user: { findUnique: async () => ({ languages: [] }) },
    } as never);
    const recommendedCalls: number[] = [];
    service.recommended = async (_userId, limit) => {
      recommendedCalls.push(limit);
      return Array.from({ length: limit }, (_, index) => ({ id: `person-${index}`, presence: "AVAILABLE" })) as never;
    };
    service.offlineFallback = async () => [];

    const result = await service.discoverable("viewer", 10, {}, 20);

    expect(recommendedCalls).toEqual([30]);
    expect(result.map(profile => profile.id)).toEqual(Array.from({ length: 10 }, (_, index) => `person-${index + 20}`));
  });

  it("excludes self and both sides of blocks while applying language and topic filters", async () => {
    const blockCalls: unknown[] = [];
    const userCalls: unknown[] = [];
    const prisma = {
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "WOMEN" }),
        findMany: async (args: unknown) => { userCalls.push(args); return []; },
      },
      userBlock: { findMany: async (args: unknown) => {
        blockCalls.push(args);
        return [
          { blockerId: "viewer", blockedId: "blocked-by-viewer" },
          { blockerId: "blocker", blockedId: "viewer" },
        ];
      } },
    };
    const service = new DiscoveryService(prisma as never);

    await service.recommended("viewer", 10, { languages: ["Hindi", "Telugu"], topics: ["Music"] });

    expect(blockCalls).toEqual([{
      where: { OR: [{ blockerId: "viewer" }, { blockedId: "viewer" }] },
      select: { blockerId: true, blockedId: true },
    }]);
    const availableQuery = userCalls[0] as { where: Record<string, unknown> };
    const busyQuery = userCalls[1] as { where: Record<string, unknown>; take: number };
    const where = availableQuery.where;
    expect(userCalls).toHaveLength(2);
    expect(where).toMatchObject({
        id: { notIn: ["viewer", "blocked-by-viewer", "blocker"] },
        status: "ACTIVE",
        dateOfBirth: { lte: expect.any(Date) },
        lastSeenAt: { gt: expect.any(Date) },
        AND: [{ OR: [{ audioCallsEnabled: true }, { videoCallsEnabled: true }] }],
        gender: "FEMALE",
        languages: { hasSome: ["Hindi", "Telugu"] },
        interests: { hasSome: ["Music"] },
    });
    expect(where.lastSeenAt).toEqual({ gt: expect.any(Date) });
    expect(where.dateOfBirth).toEqual({ lte: expect.any(Date) });
    const activeAfter = (where.lastSeenAt as { gt: Date }).gt;
    expect(activeAfter.getTime()).toBeGreaterThan(Date.now() - 5 * 60 * 1000 - 1000);
    expect(activeAfter.getTime()).toBeLessThanOrEqual(Date.now());
    expect(userCalls[0]).toMatchObject({
      orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
      take: 10,
    });
    expect(where.initiatedCalls).toMatchObject({ none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } });
    expect(where.receivedCalls).toMatchObject({ none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } });
    expect(busyQuery.where.OR).toEqual([
      { initiatedCalls: { some: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } } },
      { receivedCalls: { some: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } } },
    ]);
    expect(busyQuery.take).toBe(10);
  });

  it("preserves unfiltered recommendations and bounds the requested discovery window", async () => {
    const userCalls: unknown[] = [];
    const prisma = {
      userBlock: { findMany: async () => [] },
      user: {
        findUnique: async () => ({ gender: null, discoveryPreference: null }),
        findMany: async (args: unknown) => { userCalls.push(args); return []; },
      },
    };
    const service = new DiscoveryService(prisma as never);

    await service.recommended("viewer", 200);

    const query = userCalls[0] as { where: Record<string, unknown>; orderBy: unknown; take: number };
    expect(query.where).toMatchObject({
      id: { notIn: ["viewer"] },
      status: "ACTIVE",
      lastSeenAt: { gt: expect.any(Date) },
      dateOfBirth: { lte: expect.any(Date) },
    });
    expect(query.orderBy).toEqual([{ lastSeenAt: "desc" }, { createdAt: "desc" }]);
    expect(query.take).toBe(200);
  });

  it("returns the separate audio and video choices and language context on each profile", async () => {
    const prisma = {
      userBlock: { findMany: async () => [] },
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "EVERYONE" }),
        findMany: async () => [{
          id: "audio-only",
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
          nickname: "Audio member",
          avatarUrl: null,
          bio: null,
          languages: ["Telugu"],
          interests: ["Music"],
          lastSeenAt: new Date(),
          callAvailability: "AUDIO",
          gender: "FEMALE",
          audioCallsEnabled: true,
          videoCallsEnabled: false,
          defaultAvatarId: null,
          defaultAvatar: null,
          initiatedCalls: [],
          receivedCalls: [],
        }],
      },
    };
    const result = await new DiscoveryService(prisma as never).recommended("viewer", 10, { languages: ["Telugu"] });

    expect(result[0]).toMatchObject({
      id: "audio-only",
      online: true,
      presence: "AVAILABLE",
      languages: ["Telugu"],
      audioCallsEnabled: true,
      videoCallsEnabled: false,
      callAvailability: "AUDIO",
    });
  });

  it("requires an explicit preference for Other-gender discovery", async () => {
    const prisma = {
      user: { findUnique: async () => ({ gender: "OTHER", discoveryPreference: null }), findMany: async () => { throw new Error("must not query"); } },
      userBlock: { findMany: async () => { throw new Error("must not query"); } },
    };
    const result = await new DiscoveryService(prisma as never).recommended("viewer", 10);
    expect(result).toEqual([]);
  });

  it("returns opted-in offline fallback profiles with all call actions disabled", async () => {
    const queries: unknown[] = [];
    const prisma = {
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "WOMEN" }),
        findMany: async (args: unknown) => {
          queries.push(args);
          return [{
            id: "offline-woman",
            dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
            nickname: "Offline member",
            avatarUrl: null,
            bio: null,
            languages: ["Telugu"],
            interests: ["Music"],
            lastSeenAt: null,
            callAvailability: "AUDIO",
            gender: "FEMALE",
            audioCallsEnabled: true,
            videoCallsEnabled: true,
            defaultAvatarId: null,
            defaultAvatar: null,
          }];
        },
      },
      userBlock: { findMany: async () => [{ blockerId: "viewer", blockedId: "excluded" }] },
    };
    const result = await new DiscoveryService(prisma as never).offlineFallback("viewer", 8, {
      languages: ["Telugu"], topics: ["Music"],
    });

    const where = (queries[0] as { where: Record<string, unknown> }).where;
    expect(where).toMatchObject({
      id: { notIn: ["viewer", "excluded"] },
      status: "ACTIVE",
      dateOfBirth: { lte: expect.any(Date) },
      AND: [
        { initiatedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } } },
        { receivedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } } },
      ],
      OR: [
        { offlineSinceAt: { not: null } },
        { lastSeenAt: null },
        { lastSeenAt: { lte: expect.any(Date) } },
      ],
      gender: "FEMALE",
      languages: { hasSome: ["Telugu"] },
      interests: { hasSome: ["Music"] },
    });
    expect(result[0]).toMatchObject({
      presence: "OFFLINE",
      online: false,
      callAvailability: null,
      audioCallsEnabled: false,
      videoCallsEnabled: false,
    });
  });

  it("filters relation-derived availability before applying the discovery limit", async () => {
    const now = Date.now();
    const findManyTakes: number[] = [];
    const candidates = [
      {
        id: "busy-newest",
        dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        nickname: "Busy member",
        avatarUrl: null,
        bio: null,
        languages: ["Telugu"],
        interests: [],
        lastSeenAt: new Date(now),
        callAvailability: "AUDIO",
        gender: "FEMALE",
        audioCallsEnabled: true,
        videoCallsEnabled: false,
        defaultAvatarId: null,
        defaultAvatar: null,
        initiatedCalls: [{ id: "active-call" }],
        receivedCalls: [],
      },
      {
        id: "available-older-heartbeat",
        dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        nickname: "Available member",
        avatarUrl: null,
        bio: null,
        languages: ["Telugu"],
        interests: [],
        lastSeenAt: new Date(now - 1_000),
        callAvailability: "AUDIO",
        gender: "FEMALE",
        audioCallsEnabled: true,
        videoCallsEnabled: false,
        defaultAvatarId: null,
        defaultAvatar: null,
        initiatedCalls: [],
        receivedCalls: [],
      },
    ];
    const prisma = {
      userBlock: { findMany: async () => [] },
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "EVERYONE", languages: [] }),
        findMany: async (args: { take: number; where: Record<string, unknown> }) => {
          findManyTakes.push(args.take);
          // The busy candidate has the newest heartbeat; the relation filters
          // must still let the older AVAILABLE profile fill the first slot.
          if ("initiatedCalls" in args.where) {
            return candidates.filter(candidate => candidate.initiatedCalls.length === 0 && candidate.receivedCalls.length === 0).slice(0, args.take);
          }
          return candidates.filter(candidate => candidate.initiatedCalls.length > 0 || candidate.receivedCalls.length > 0).slice(0, args.take);
        },
      },
    };

    const result = await new DiscoveryService(prisma as never).discoverable("viewer", 1);

    expect(findManyTakes).toEqual([1]);
    expect(result.map(profile => profile.id)).toEqual(["available-older-heartbeat"]);
    expect(result[0]?.presence).toBe("AVAILABLE");
  });

  it("returns online profiles before offline and removes duplicates within the limit", async () => {
    const service = new DiscoveryService({ user: { findUnique: async () => ({ languages: ["Telugu"] }) } } as never);
    service.recommended = async () => [
      { id: "available", presence: "AVAILABLE" },
      { id: "busy", presence: "BUSY" },
    ] as never;
    service.offlineFallback = async () => [
      { id: "busy", presence: "OFFLINE" },
      { id: "offline", presence: "OFFLINE" },
    ] as never;

    const result = await service.discoverable("viewer", 3);

    expect(result.map(profile => profile.id)).toEqual(["available", "busy", "offline"]);
    expect(result.map(profile => profile.presence)).toEqual(["AVAILABLE", "BUSY", "OFFLINE"]);
  });
});
