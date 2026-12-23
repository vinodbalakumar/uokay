import { NotFoundException } from "@nestjs/common";
import { NotificationsService } from "./notifications.service.js";
import type { PrismaService } from "./prisma.service.js";

const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const notificationId = "796ea74f-c2b5-4847-9943-49f9883a8a77";

describe("NotificationsService", () => {
  it("writes deduplicated in-app favourite-online alerts only for eligible, opted-in, unblocked owners outside cooldown", async () => {
    const owners = [{ ownerId: "owner-a" }, { ownerId: "owner-b" }];
    let targetWhere: unknown;
    let favouriteWhere: unknown;
    let cooldownWhere: unknown;
    let createArgs: unknown;
    let deliveryArgs: unknown;
    const pushRegistrations = [{ id: "registration-1", userId: "owner-b" }];
    const tx = {
      user: { findFirst: async ({ where }: { where: unknown }) => { targetWhere = where; return ({ id: userId, nickname: "Mira" }); } },
      userFavourite: { findMany: async ({ where }: { where: unknown }) => { favouriteWhere = where; return owners; } },
      notification: {
        findMany: async ({ where }: { where: unknown }) => {
          if ("userId" in (where as object)) { cooldownWhere = where; return [{ userId: "owner-a" }]; }
          return [{ id: notificationId, userId: "owner-b", dedupeKey: "favourite-online:owner-b" }];
        },
        createMany: async (args: unknown) => { createArgs = args; return { count: 1 }; },
      },
      nativePushRegistration: { findMany: async () => pushRegistrations },
      nativePushDelivery: { createMany: async (args: unknown) => { deliveryArgs = args; return { count: 1 }; } },
    };
    const prisma = { $transaction: async (operation: (client: typeof tx) => unknown) => operation(tx) };
    const service = new NotificationsService(prisma as unknown as PrismaService);
    const eventAt = new Date("2026-12-22T12:00:00Z");
    await expect(service.recordFavouriteAvailable(userId, "ONLINE:123", eventAt)).resolves.toBe(1);
    expect(targetWhere).toEqual({
      id: userId, status: "ACTIVE", presencePreference: "ONLINE", offlineSinceAt: null,
      lastSeenAt: { gte: new Date(eventAt.getTime() - 5 * 60_000) },
      initiatedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
      receivedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
    });
    expect(favouriteWhere).toEqual({ targetId: userId, owner: {
      status: "ACTIVE", notifyFavouriteOnline: true,
      blocksMade: { none: { blockedId: userId } }, blocksReceived: { none: { blockerId: userId } },
    } });
    expect(cooldownWhere).toEqual({ userId: { in: ["owner-a", "owner-b"] }, kind: "FAVOURITE_AVAILABLE", sourceUserId: userId, createdAt: { gte: new Date(eventAt.getTime() - 30 * 60_000) } });
    expect(createArgs).toEqual({ skipDuplicates: true, data: [{
      userId: "owner-b", kind: "FAVOURITE_AVAILABLE", title: "A favourite is available",
      body: "Mira is back online and available.", sourceUserId: userId,
      dedupeKey: `favourite-online:owner-b:${userId}:ONLINE:123`, createdAt: new Date("2026-12-22T12:00:00Z"),
    }] });
    expect(deliveryArgs).toEqual({ skipDuplicates: true, data: [{
      notificationId, registrationId: "registration-1", recipientUserId: "owner-b", event: "FAVOURITE_AVAILABLE",
      idempotencyKey: `native:${notificationId}:registration-1`, payload: { route: "favourites" }, createdAt: eventAt,
    }] });
  });

  it("fails closed when the favourite is hidden, stale, or busy", async () => {
    let favouriteQueries = 0;
    const tx = {
      user: { findFirst: async () => null },
      userFavourite: { findMany: async () => { favouriteQueries += 1; return [{ ownerId: "owner-a" }]; } },
      notification: { findMany: async () => [], createMany: async () => ({ count: 1 }) },
      nativePushRegistration: { findMany: async () => [] },
      nativePushDelivery: { createMany: async () => ({ count: 0 }) },
    };
    const prisma = { $transaction: async (operation: (client: typeof tx) => unknown) => operation(tx) };
    const service = new NotificationsService(prisma as unknown as PrismaService);
    await expect(service.recordFavouriteAvailable(userId, "OFFLINE:1")).resolves.toBe(0);
    expect(favouriteQueries).toBe(0);
  });

  it("uses unique outbox keys to tolerate duplicate event processing", async () => {
    const tx = {
      user: { findFirst: async () => ({ id: userId, nickname: "Mira" }) },
      userFavourite: { findMany: async () => [{ ownerId: "owner-a" }] },
      notification: { findMany: async () => [], createMany: async ({ skipDuplicates }: { skipDuplicates: boolean }) => { expect(skipDuplicates).toBe(true); return { count: 0 }; } },
      nativePushRegistration: { findMany: async () => [] },
      nativePushDelivery: { createMany: async () => ({ count: 0 }) },
    };
    const prisma = { $transaction: async (operation: (client: typeof tx) => unknown) => operation(tx) };
    const service = new NotificationsService(prisma as unknown as PrismaService);
    await expect(service.recordFavouriteAvailable(userId, "ONLINE:123")).resolves.toBe(0);
  });

  it("lists only the caller's newest 50 notifications", async () => {
    const row = {
      id: notificationId,
      kind: "FRIEND_REQUEST",
      title: "New friend request",
      body: "Someone sent you a friend request.",
      createdAt: new Date("2026-12-12T12:00:00.000Z"),
      readAt: null,
      userId,
    };
    let args: unknown;
    const prisma = { notification: { findMany: async (value: unknown) => { args = value; return [row]; } } };
    const service = new NotificationsService(prisma as unknown as PrismaService);
    const result = await service.list(userId);
    expect(args).toEqual({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50 });
    expect(result).toEqual([{
      id: notificationId,
      kind: "FRIEND_REQUEST",
      title: "New friend request",
      body: "Someone sent you a friend request.",
      createdAt: "2026-12-12T12:00:00.000Z",
      readAt: null,
    }]);
  });

  it("marks a notification read only for its owner", async () => {
    const row = {
      id: notificationId,
      kind: "FRIEND_ACCEPTED",
      title: "Friend request accepted",
      body: "Your friend request was accepted.",
      createdAt: new Date("2026-12-12T12:00:00.000Z"),
      readAt: new Date("2026-12-12T12:05:00.000Z"),
    };
    let where: unknown;
    const prisma = { notification: {
      updateMany: async (args: { where: unknown }) => { where = args.where; return { count: 1 }; },
      findFirstOrThrow: async () => row,
    } };
    const service = new NotificationsService(prisma as unknown as PrismaService);
    const result = await service.markRead(userId, notificationId);
    expect(where).toEqual({ id: notificationId, userId });
    expect(result.readAt).toBe("2026-12-12T12:05:00.000Z");
  });

  it("does not reveal another user's notification when marking it read", async () => {
    const prisma = { notification: { updateMany: async () => ({ count: 0 }) } };
    const service = new NotificationsService(prisma as unknown as PrismaService);
    await expect(service.markRead(userId, notificationId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("marks only the caller's unread notifications as read", async () => {
    let args: unknown;
    const prisma = { notification: { updateMany: async (value: unknown) => { args = value; return { count: 2 }; } } };
    const service = new NotificationsService(prisma as unknown as PrismaService);
    await expect(service.markAllRead(userId)).resolves.toEqual({ updated: 2 });
    expect(args).toEqual({ where: { userId, readAt: null }, data: { readAt: expect.any(Date) } });
  });
});
