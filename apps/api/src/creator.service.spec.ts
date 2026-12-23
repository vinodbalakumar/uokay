import { describe, expect, it } from "@jest/globals";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { ForbiddenException } from "@nestjs/common";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CreatorService } from "./creator.service.js";
import { configuration } from "./config.js";

async function withSyntheticQaCredentialAllowlist(userIds: readonly string[], run: () => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "uokay-qa-creator-test-"));
  const file = join(directory, "qa-credentials.json");
  const previous = configuration.qaOtpCredentialsFile;
  const accounts = userIds.map((userId, index) => ({
    phoneE164: `+120255501${String(40 + index).padStart(2, "0")}`,
    userId,
    code: randomBytes(32).toString("base64url"),
  }));
  await writeFile(file, JSON.stringify({ accounts }), { encoding: "utf8", mode: 0o600 });
  configuration.qaOtpCredentialsFile = file;
  try {
    await run();
  } finally {
    configuration.qaOtpCredentialsFile = previous;
    await rm(directory, { recursive: true, force: true });
  }
}

describe("CreatorService.discover", () => {
  it("returns approved adult active profiles with authoritative presence and excludes blocked users", async () => {
    const queries: unknown[] = [];
    const now = Date.now();
    const publicProfile = {
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      avatarUrl: null,
      bio: "A public bio",
      languages: ["Telugu"],
      interests: ["Music"],
      callAvailability: "AUDIO",
      gender: "FEMALE",
      audioCallsEnabled: true,
      videoCallsEnabled: false,
      defaultAvatarId: null,
      defaultAvatar: null,
      receivedCalls: [],
    };
    const prisma = {
      userBlock: {
        findMany: async () => [
          { blockerId: "viewer", blockedId: "blocked-by-viewer" },
          { blockerId: "blocker", blockedId: "viewer" },
        ],
      },
      creatorApplication: {
        findMany: async (args: unknown) => {
          queries.push(args);
          return [
            {
              displayName: "Offline creator",
              introduction: "Private review text must not be returned.",
              user: {
                ...publicProfile,
                id: "offline-creator",
                nickname: "Offline profile",
                lastSeenAt: new Date(now - 10 * 60 * 1000),
                initiatedCalls: [],
              },
            },
            {
              displayName: "Busy creator",
              introduction: "Also private review text.",
              user: {
                ...publicProfile,
                id: "busy-creator",
                nickname: "Busy profile",
                lastSeenAt: new Date(now),
                initiatedCalls: [{ id: "active-call" }],
              },
            },
            {
              displayName: "Available creator",
              introduction: "Approved public profile.",
              user: {
                ...publicProfile,
                id: "available-creator",
                nickname: "Available profile",
                lastSeenAt: new Date(now),
                initiatedCalls: [],
                creatorFollowsReceived: [{ followerId: "viewer" }],
                hostedRooms: [{ id: "live-room", title: "Music chat", language: "Telugu", createdAt: new Date(now), participants: [{ id: "host" }, { id: "listener" }] }],
              },
            },
          ];
        },
      },
    };

    const roomsService = { getCreatorLiveMediaSnapshots: async (rooms: Array<{ roomId: string }>) => new Map(rooms.map(({ roomId }) => [roomId, { viewerCount: 7, mediaMode: "VIDEO" as const }])) };
    const result = await new CreatorService(prisma as never, roomsService as never).discover("viewer", 20);

    const query = queries[0] as { where: Record<string, unknown>; take: number; include: Record<string, unknown> };
    expect(query.where).toMatchObject({
      status: "APPROVED",
      userId: { notIn: ["viewer", "blocked-by-viewer", "blocker"] },
      user: { status: "ACTIVE", dateOfBirth: { lte: expect.any(Date) } },
    });
    expect(query.take).toBe(50);
    expect(query.include.user).toBeDefined();
    expect(result.map(({ displayName, presence }) => [displayName, presence])).toEqual([
      ["Available creator", "AVAILABLE"],
      ["Busy creator", "BUSY"],
      ["Offline creator", "OFFLINE"],
    ]);
    expect(result[0]).toMatchObject({
      id: "available-creator",
      nickname: "Available profile",
      age: expect.any(Number),
      languages: ["Telugu"],
      audioCallsEnabled: true,
      videoCallsEnabled: false,
      isFollowing: true,
      liveRoom: { id: "live-room", title: "Music chat", language: "Telugu", viewerCount: 7, mediaMode: "VIDEO" },
    });
    expect(result[0]).not.toHaveProperty("introduction");
    expect(result[0]).not.toHaveProperty("isVerified");
    expect(result[0]).not.toHaveProperty("isLive");
    expect(result[0]).not.toHaveProperty("viewerCount");
  });

  it("sorts by computed presence before applying the requested page limit", async () => {
    const now = Date.now();
    const profile = {
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      avatarUrl: null,
      bio: null,
      languages: [],
      interests: [],
      callAvailability: null,
      gender: "OTHER",
      audioCallsEnabled: true,
      videoCallsEnabled: true,
      defaultAvatarId: null,
      defaultAvatar: null,
      receivedCalls: [],
    };
    const prisma = {
      userBlock: { findMany: async () => [] },
      creatorApplication: {
        findMany: async () => [
          { displayName: "Busy", user: { ...profile, id: "busy", nickname: "Busy", lastSeenAt: new Date(now), initiatedCalls: [{ id: "call" }] } },
          { displayName: "Available", user: { ...profile, id: "available", nickname: "Available", lastSeenAt: new Date(now), initiatedCalls: [] } },
        ],
      },
    };

    const result = await new CreatorService(prisma as never).discover("viewer", 1);
    expect(result.map(({ displayName, presence }) => [displayName, presence])).toEqual([["Available", "AVAILABLE"]]);
  });

  it("clamps creator discovery to 50 profiles", async () => {
    const queries: unknown[] = [];
    const prisma = {
      userBlock: { findMany: async () => [] },
      creatorApplication: { findMany: async (args: unknown) => { queries.push(args); return []; } },
    };

    await new CreatorService(prisma as never).discover("viewer", 500);

    expect(queries[0]).toMatchObject({ take: 50, where: { status: "APPROVED", userId: { notIn: ["viewer"] } } });
  });
});

describe("temporary QA creator profile", () => {
  it("returns a clearly temporary, expiring host view only for the configured QA account", async () => {
    const previous = { userId: configuration.qaTemporaryCreatorUserId, startsAt: configuration.qaTemporaryCreatorStartsAt, expiresAt: configuration.qaTemporaryCreatorExpiresAt };
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    configuration.qaTemporaryCreatorUserId = "qa-user-1681";
    configuration.qaTemporaryCreatorStartsAt = startsAt;
    configuration.qaTemporaryCreatorExpiresAt = expiresAt;
    try {
      await withSyntheticQaCredentialAllowlist(["qa-user-1681"], async () => {
        const prisma = {
          creatorApplication: { findUnique: async () => null },
          user: { findUnique: async () => ({ id: "qa-user-1681", nickname: "QA profile", status: "ACTIVE", qaTestAccount: true, dateOfBirth: new Date("1990-01-01T00:00:00.000Z") }) },
        };
        const application = await new CreatorService(prisma as never).getApplication("qa-user-1681");
        expect(application).toMatchObject({ displayName: "QA profile", status: "APPROVED", qaTemporary: true, qaAccessExpiresAt: expiresAt });
        expect(await new CreatorService(prisma as never).getApplication("same-name-non-qa")).toBeNull();
      });
    } finally {
      configuration.qaTemporaryCreatorUserId = previous.userId;
      configuration.qaTemporaryCreatorStartsAt = previous.startsAt;
      configuration.qaTemporaryCreatorExpiresAt = previous.expiresAt;
    }
  });

  it("fails closed when the configured account id is missing from the protected QA credential allowlist", async () => {
    const previous = { userId: configuration.qaTemporaryCreatorUserId, startsAt: configuration.qaTemporaryCreatorStartsAt, expiresAt: configuration.qaTemporaryCreatorExpiresAt };
    configuration.qaTemporaryCreatorUserId = "qa-user-1681";
    configuration.qaTemporaryCreatorStartsAt = new Date(Date.now() - 60_000).toISOString();
    configuration.qaTemporaryCreatorExpiresAt = new Date(Date.now() + 60_000).toISOString();
    let userLookups = 0;
    try {
      await withSyntheticQaCredentialAllowlist(["different-approved-qa-user"], async () => {
        const service = new CreatorService({
          creatorApplication: { findUnique: async () => null },
          user: { findUnique: async () => { userLookups += 1; return { id: "qa-user-1681", nickname: "QA profile", status: "ACTIVE", qaTestAccount: true, dateOfBirth: new Date("1990-01-01T00:00:00.000Z") }; } },
        } as never);
        await expect(service.getApplication("qa-user-1681")).resolves.toBeNull();
      });
      expect(userLookups).toBe(0);
    } finally {
      configuration.qaTemporaryCreatorUserId = previous.userId;
      configuration.qaTemporaryCreatorStartsAt = previous.startsAt;
      configuration.qaTemporaryCreatorExpiresAt = previous.expiresAt;
    }
  });

  it("discovers only the configured QA account from its real saved profile and never fabricates a live room", async () => {
    const previous = { userId: configuration.qaTemporaryCreatorUserId, startsAt: configuration.qaTemporaryCreatorStartsAt, expiresAt: configuration.qaTemporaryCreatorExpiresAt };
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    configuration.qaTemporaryCreatorUserId = "qa-user-1681";
    configuration.qaTemporaryCreatorStartsAt = startsAt;
    configuration.qaTemporaryCreatorExpiresAt = expiresAt;
    try {
      await withSyntheticQaCredentialAllowlist(["qa-user-1681"], async () => {
        const account = {
        id: "qa-user-1681", nickname: "Saved QA name", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        status: "ACTIVE", qaTestAccount: true, avatarUrl: null, bio: "Saved profile bio", languages: ["Telugu"], interests: [],
        lastSeenAt: new Date(), callAvailability: "AUDIO", gender: "FEMALE", audioCallsEnabled: true, videoCallsEnabled: false,
        defaultAvatarId: null, defaultAvatar: null, initiatedCalls: [], receivedCalls: [], creatorFollowsReceived: [], hostedRooms: [],
      };
        const prisma = {
          userBlock: { findMany: async () => [] },
          creatorApplication: { findMany: async () => [] },
          user: { findUnique: async () => account },
        };
        const profiles = await new CreatorService(prisma as never).discover("viewer", 20);
        expect(profiles).toMatchObject([{ id: "qa-user-1681", nickname: "Saved QA name", displayName: "Saved QA name", bio: "Saved profile bio", qaTemporary: true, liveRoom: null }]);
        expect(await new CreatorService({ ...prisma, user: { findUnique: async () => ({ ...account, id: "other-user", qaTestAccount: false }) } } as never).discover("viewer", 20)).toEqual([]);
      });
    } finally {
      configuration.qaTemporaryCreatorUserId = previous.userId;
      configuration.qaTemporaryCreatorStartsAt = previous.startsAt;
      configuration.qaTemporaryCreatorExpiresAt = previous.expiresAt;
    }
  });
});

describe("CreatorService creator follows", () => {
  it("upserts an idempotent follow only for an approved active adult creator", async () => {
    const writes: unknown[] = [];
    const prisma = {
      userBlock: { findFirst: async () => null },
      creatorApplication: { findFirst: async () => ({ userId: "creator" }) },
      creatorFollow: { upsert: async (args: unknown) => { writes.push(args); return {}; } },
    };
    const service = new CreatorService(prisma as never);

    await expect(service.follow("viewer", "creator")).resolves.toEqual({ creatorId: "creator", isFollowing: true });
    await expect(service.follow("viewer", "creator")).resolves.toEqual({ creatorId: "creator", isFollowing: true });
    expect(writes).toHaveLength(2);
    expect(writes[0]).toMatchObject({
      where: { followerId_creatorId: { followerId: "viewer", creatorId: "creator" } },
      create: { followerId: "viewer", creatorId: "creator" },
      update: {},
    });
  });

  it("does not follow a blocked or unapproved creator", async () => {
    const blocked = new CreatorService({
      userBlock: { findFirst: async () => ({ id: "block" }) },
      creatorApplication: { findFirst: async () => ({ userId: "creator" }) },
      creatorFollow: { upsert: async () => { throw new Error("must not write"); } },
    } as never);
    await expect(blocked.follow("viewer", "creator")).rejects.toMatchObject({ status: 403 });

    const unapproved = new CreatorService({
      userBlock: { findFirst: async () => null },
      creatorApplication: { findFirst: async () => null },
      creatorFollow: { upsert: async () => { throw new Error("must not write"); } },
    } as never);
    await expect(unapproved.follow("viewer", "creator")).rejects.toMatchObject({ status: 404 });
  });

  it("unfollowing is idempotent", async () => {
    let deleteCount = 0;
    const service = new CreatorService({ creatorFollow: { deleteMany: async (args: unknown) => { deleteCount++; return args; } } as never } as never);
    await expect(service.unfollow("viewer", "creator")).resolves.toEqual({ creatorId: "creator", isFollowing: false });
    await expect(service.unfollow("viewer", "creator")).resolves.toEqual({ creatorId: "creator", isFollowing: false });
    expect(deleteCount).toBe(2);
  });
});

describe("CreatorService.startLive", () => {
  it("creates a selected audio/video broadcast only through the CELEBRITY_LIVE room category", async () => {
    let createInput: unknown;
    const prisma = {
      creatorApplication: { findUnique: async () => ({ status: "APPROVED" }) },
      liveRoom: { findFirst: async () => null },
    };
    const rooms = { create: async (_userId: string, input: unknown) => { createInput = input; return { id: "room-live", category: "CELEBRITY_LIVE" }; } };

    const result = await new CreatorService(prisma as never, rooms as never).startLive("approved-creator", { title: "Music hour", language: "Telugu", mediaMode: "VIDEO" });

    expect(createInput).toEqual({ title: "Music hour", language: "Telugu", mediaMode: "VIDEO", category: "CELEBRITY_LIVE" });
    expect(result).toEqual({ room: { id: "room-live", category: "CELEBRITY_LIVE" }, mediaMode: "VIDEO" });
  });

  it("does not create a live room for a pending creator application", async () => {
    const prisma = {
      creatorApplication: { findUnique: async () => ({ status: "PENDING" }) },
      liveRoom: { findFirst: async () => null },
    };
    const rooms = { create: async () => { throw new Error("must not create"); } };

    await expect(new CreatorService(prisma as never, rooms as never).startLive("pending-creator", { title: "Music hour", language: "Telugu", mediaMode: "AUDIO" }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });
});
