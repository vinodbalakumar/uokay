import { Injectable, NotFoundException } from "@nestjs/common";
import type { NotificationKind, Prisma } from "@prisma/client";
import type { NotificationView } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<NotificationView[]> {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    });
    return rows.map((row) => this.toView(row));
  }

  async markRead(userId: string, id: string): Promise<NotificationView> {
    const result = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { readAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException({ code: "NOTIFICATION_NOT_FOUND", message: "Notification not found." });
    }
    const row = await this.prisma.notification.findFirstOrThrow({ where: { id, userId } });
    return this.toView(row);
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  /** Persist an in-app outbox item for a verified offline -> available edge.
   * No remote push is sent here; the existing notifications inbox is the delivery surface. */
  async recordFavouriteAvailable(targetId: string, transitionKey: string, now = new Date()): Promise<number> {
    return this.prisma.$transaction((tx) => this.recordFavouriteAvailableInTransaction(tx, targetId, transitionKey, now));
  }

  async recordFavouriteAvailableInTransaction(tx: Prisma.TransactionClient, targetId: string, transitionKey: string, now = new Date()): Promise<number> {
      const target = await tx.user.findFirst({
        where: {
          id: targetId,
          status: "ACTIVE",
          presencePreference: "ONLINE",
          offlineSinceAt: null,
          lastSeenAt: { gte: new Date(now.getTime() - 5 * 60 * 1000) },
          initiatedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
          receivedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
        },
        select: { id: true, nickname: true },
      });
      if (!target) return 0;

      const favourites = await tx.userFavourite.findMany({
        where: {
          targetId,
          owner: {
            status: "ACTIVE",
            notifyFavouriteOnline: true,
            blocksMade: { none: { blockedId: targetId } },
            blocksReceived: { none: { blockerId: targetId } },
          },
        },
        select: { ownerId: true },
      });
      if (!favourites.length) return 0;

      const cutoff = new Date(now.getTime() - 30 * 60 * 1000);
      const recent = await tx.notification.findMany({
        where: {
          userId: { in: favourites.map(({ ownerId }) => ownerId) },
          kind: "FAVOURITE_AVAILABLE",
          sourceUserId: targetId,
          createdAt: { gte: cutoff },
        },
        select: { userId: true },
      });
      const cooledDown = new Set(recent.map(({ userId }) => userId));
      const data = favourites
        .filter(({ ownerId }) => !cooledDown.has(ownerId))
        .map(({ ownerId }) => ({
          userId: ownerId,
          kind: "FAVOURITE_AVAILABLE" as NotificationKind,
          title: "A favourite is available",
          body: `${target.nickname} is back online and available.`,
          sourceUserId: target.id,
          dedupeKey: `favourite-online:${ownerId}:${target.id}:${transitionKey}`,
          createdAt: now,
        }));
      if (!data.length) return 0;
      const result = await tx.notification.createMany({ data, skipDuplicates: true });
      if (data.length) {
        const persisted = await tx.notification.findMany({
          where: { dedupeKey: { in: data.map(({ dedupeKey }) => dedupeKey) } },
          select: { id: true, userId: true, dedupeKey: true },
        });
        const registrations = persisted.length ? await tx.nativePushRegistration.findMany({
          where: {
            userId: { in: persisted.map(({ userId }) => userId) },
            authorizedEvents: { has: "FAVOURITE_AVAILABLE" },
            session: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          },
          select: { id: true, userId: true },
        }) : [];
        if (registrations.length) {
          const notificationByOwner = new Map(persisted.map((notification) => [notification.userId, notification]));
          await tx.nativePushDelivery.createMany({
            data: registrations.flatMap((registration) => {
              const notification = notificationByOwner.get(registration.userId);
              if (!notification) return [];
              return [{
                notificationId: notification.id,
                registrationId: registration.id,
                recipientUserId: registration.userId,
                event: "FAVOURITE_AVAILABLE" as const,
                idempotencyKey: `native:${notification.id}:${registration.id}`,
                payload: { route: "favourites" },
                createdAt: now,
              }];
            }),
            skipDuplicates: true,
          });
        }
      }
      return result.count;
  }

  private toView(row: {
    id: string;
    kind: NotificationView["kind"];
    title: string;
    body: string;
    createdAt: Date;
    readAt: Date | null;
  }): NotificationView {
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      readAt: row.readAt?.toISOString() ?? null,
    };
  }
}
