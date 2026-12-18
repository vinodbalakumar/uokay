import { NotFoundException } from "@nestjs/common";
import { NotificationsService } from "./notifications.service.js";
import type { PrismaService } from "./prisma.service.js";

const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const notificationId = "796ea74f-c2b5-4847-9943-49f9883a8a77";

describe("NotificationsService", () => {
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
