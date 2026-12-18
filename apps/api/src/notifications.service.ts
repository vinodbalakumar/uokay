import { Injectable, NotFoundException } from "@nestjs/common";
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
