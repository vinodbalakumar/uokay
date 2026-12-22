import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { BlockedAccountView, SafetyReport } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { closeLiveKitCallRooms, terminateCallsAndCollectMedia } from "./call-media-rtc.js";

@Injectable()
export class SafetyService {
  constructor(private readonly prisma: PrismaService) {}

  async listBlocks(blockerId: string): Promise<BlockedAccountView[]> {
    const blocks = await this.prisma.userBlock.findMany({
      where: { blockerId },
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        blocked: {
          select: {
            id: true,
            nickname: true,
            avatarUrl: true,
            bio: true,
            languages: true,
            interests: true,
          },
        },
      },
    });
    return blocks.map(({ createdAt, blocked }) => ({
      ...blocked,
      blockedAt: createdAt.toISOString(),
    }));
  }

  async unblock(blockerId: string, blockedId: string): Promise<{ unblocked: true }> {
    await this.prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
    return { unblocked: true };
  }

  async report(reporterId: string, input: SafetyReport): Promise<{ id: string; status: "OPEN"; createdAt: string }> {
    if (reporterId === input.subjectUserId) {
      throw new BadRequestException({ code: "SELF_REPORT", message: "You cannot report your own account." });
    }
    const subject = await this.prisma.user.findFirst({ where: { id: input.subjectUserId, status: "ACTIVE" }, select: { id: true } });
    if (!subject) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "The reported account was not found." });
    const report = await this.prisma.safetyReport.create({
      data: {
        reporterId,
        subjectId: input.subjectUserId,
        category: input.category,
        details: input.details?.trim() || null,
      },
    });
    return { id: report.id, status: "OPEN", createdAt: report.createdAt.toISOString() };
  }

  async block(blockerId: string, blockedId: string, reason?: string): Promise<{ blocked: true }> {
    if (blockerId === blockedId) {
      throw new BadRequestException({ code: "SELF_BLOCK", message: "You cannot block your own account." });
    }
    const blocked = await this.prisma.user.findFirst({ where: { id: blockedId, status: "ACTIVE" }, select: { id: true } });
    if (!blocked) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "The account was not found." });
    const endedRooms = await this.prisma.$transaction(async (tx) => {
      // Serialize block creation with server-authoritative favourite availability events.
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "users" WHERE "id" IN (${blockerId}::uuid, ${blockedId}::uuid) ORDER BY "id" FOR UPDATE`;
      await tx.userBlock.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId } },
        update: { reason: reason?.trim() || null },
        create: { blockerId, blockedId, reason: reason?.trim() || null },
      });
      await tx.userFavourite.deleteMany({
        where: { OR: [{ ownerId: blockerId, targetId: blockedId }, { ownerId: blockedId, targetId: blockerId }] },
      });
      const roomsToClose = await terminateCallsAndCollectMedia(tx,
        {
          OR: [
            { initiatorId: blockerId, receiverId: blockedId },
            { initiatorId: blockedId, receiverId: blockerId },
          ],
          status: { in: ["QUEUED", "RINGING", "ACTIVE"] },
        },
        { status: "CANCELLED", endedAt: new Date() },
      );
      const now = new Date();
      const sharedRooms = await tx.roomParticipant.findMany({
        where: {
          leftAt: null,
          room: { status: "LIVE", participants: { some: { userId: blockerId, leftAt: null } } },
          userId: blockedId,
        },
        select: { roomId: true },
      });
      const roomIds = [...new Set(sharedRooms.map((row) => row.roomId))];
      if (roomIds.length) {
        await tx.roomParticipant.updateMany({ where: { roomId: { in: roomIds }, userId: { in: [blockerId, blockedId] }, leftAt: null }, data: { leftAt: now } });
      }
      return roomsToClose;
    });
    await closeLiveKitCallRooms(endedRooms);
    return { blocked: true };
  }
}
