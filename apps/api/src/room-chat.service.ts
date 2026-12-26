import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable } from "@nestjs/common";
import type { RoomMessage } from "@uokay/contracts";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import { toUserProfile } from "./users.js";

const userPresenceInclude = {
  initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
  receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
} satisfies Prisma.UserInclude;

@Injectable()
export class RoomChatService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, roomId: string): Promise<RoomMessage[]> {
    await this.assertMember(userId, roomId);
    const messages = await this.prisma.roomMessage.findMany({
      where: { roomId, sender: { status: "ACTIVE", blocksMade: { none: { blockedId: userId } }, blocksReceived: { none: { blockerId: userId } } } },
      include: { sender: { include: userPresenceInclude } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    });
    return messages.reverse().map((message) => ({
      id: message.id,
      roomId: message.roomId,
      sender: toUserProfile(message.sender),
      body: message.body,
      createdAt: message.createdAt.toISOString(),
    }));
  }

  async send(userId: string, roomId: string, body: string): Promise<RoomMessage> {
    const normalizedBody = body.trim();
    if (!normalizedBody || normalizedBody.length > 1000) {
      throw new BadRequestException({ code: "ROOM_MESSAGE_INVALID", message: "Room messages must contain 1–1000 characters." });
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const membership = await this.assertMember(userId, roomId, tx);
        // Serializable range-read + insert rejects concurrent writers racing the limit.
        const recent = await tx.roomMessage.count({ where: { roomId, senderId: userId, createdAt: { gte: new Date(Date.now() - 60_000) } } });
        if (recent >= 20) throw new HttpException({ code: "ROOM_MESSAGE_RATE_LIMIT", message: "Please wait before sending more room messages." }, HttpStatus.TOO_MANY_REQUESTS);
        const message = await tx.roomMessage.create({ data: { roomId, senderId: userId, body: normalizedBody } });
        return {
          id: message.id,
          roomId: message.roomId,
          sender: toUserProfile(membership.user),
          body: message.body,
          createdAt: message.createdAt.toISOString(),
        };
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "ROOM_CHANGED", message: "The room changed while your message was being sent. Refresh and try again." });
      throw error;
    }
  }

  private async assertMember(userId: string, roomId: string, db: Prisma.TransactionClient | PrismaService = this.prisma) {
    const membership = await db.roomParticipant.findFirst({
      where: { roomId, userId, leftAt: null, user: { status: "ACTIVE" }, room: { status: "LIVE" } },
      include: { user: { include: userPresenceInclude }, room: { select: { status: true, participants: { where: { leftAt: null, user: { status: "ACTIVE" } }, select: { userId: true } } } } },
    });
    if (!membership) throw new ForbiddenException({ code: "ROOM_MEMBERSHIP_REQUIRED", message: "Join the live room before reading or sending messages." });
    const participantIds = membership.room.participants.map((participant) => participant.userId).filter((id) => id !== userId);
    if (participantIds.length) {
      const block = await db.userBlock.findFirst({
        where: { OR: [{ blockerId: userId, blockedId: { in: participantIds } }, { blockerId: { in: participantIds }, blockedId: userId }] },
        select: { id: true },
      });
      if (block) throw new ForbiddenException({ code: "ROOM_BLOCKED_PAIR", message: "Room chat is unavailable while a blocked pair is present." });
    }
    return membership;
  }
}

function isSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
