import { Injectable, NotFoundException } from "@nestjs/common";
import type { UserDataExport } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { withUtcLocationTimestamps } from "./location-timestamps.js";

@Injectable()
export class AccountPrivacyService {
  constructor(private readonly prisma: PrismaService) {}

  async exportAccount(userId: string): Promise<UserDataExport> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: {
      id: true, phoneE164: true, countryCode: true, dateOfBirth: true, fullName: true, nickname: true, avatarUrl: true, bio: true,
      languages: true, locationName: true, autoLocationEnabled: true, showLocation: true, locationCity: true, locationState: true,
      locationCountry: true, locationCountryCode: true, locationSource: true, locationIsApproximate: true, locationDetectedAt: true, locationUpdatedAt: true,
      interests: true, status: true, lastSeenAt: true, offlineSinceAt: true, acceptedTermsAt: true, acceptedTermsVersion: true,
      acceptedPrivacyAt: true, acceptedPrivacyVersion: true, ageSelfConfirmedAt: true, createdAt: true, updatedAt: true,
    } });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Account was not found." });

    const memberships = await this.prisma.roomParticipant.findMany({
      where: { userId }, orderBy: { joinedAt: "asc" },
      include: { room: { select: { id: true, title: true, language: true, status: true, createdAt: true, endedAt: true } } },
    });
    const roomIds = memberships.map((membership) => membership.roomId);

    const [sessions, initiatedCalls, receivedCalls, submittedReports, reportsAbout, blocksMade, blocksReceived,
      sentFriendRequests, receivedFriendRequests, conversations, creatorApplication, hostedRooms, roomMessages,
      speakerRequests, gameMemberships, ledgerEntries, demoCreditGrant, giftsSent, giftsReceived, notifications] = await Promise.all([
      this.prisma.refreshSession.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, createdAt: true, expiresAt: true, revokedAt: true } }),
      this.prisma.callSession.findMany({ where: { initiatorId: userId }, orderBy: { createdAt: "asc" }, include: { receiver: { select: { id: true, nickname: true } } } }),
      this.prisma.callSession.findMany({ where: { receiverId: userId }, orderBy: { createdAt: "asc" }, include: { initiator: { select: { id: true, nickname: true } } } }),
      this.prisma.safetyReport.findMany({ where: { reporterId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, subjectId: true, category: true, details: true, status: true, createdAt: true } }),
      this.prisma.safetyReport.findMany({ where: { subjectId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, reporterId: true, category: true, details: true, status: true, createdAt: true } }),
      this.prisma.userBlock.findMany({ where: { blockerId: userId }, orderBy: { createdAt: "asc" }, select: { blockedId: true, reason: true, createdAt: true } }),
      this.prisma.userBlock.findMany({ where: { blockedId: userId }, orderBy: { createdAt: "asc" }, select: { blockerId: true, reason: true, createdAt: true } }),
      this.prisma.friendRequest.findMany({ where: { senderId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, receiverId: true, status: true, createdAt: true, updatedAt: true } }),
      this.prisma.friendRequest.findMany({ where: { receiverId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, senderId: true, status: true, createdAt: true, updatedAt: true } }),
      this.prisma.conversation.findMany({ where: { OR: [{ participantAId: userId }, { participantBId: userId }] }, orderBy: { createdAt: "asc" }, include: {
        participantA: { select: { id: true, nickname: true } }, participantB: { select: { id: true, nickname: true } },
        messages: { orderBy: { createdAt: "asc" }, select: { id: true, senderId: true, body: true, readAt: true, createdAt: true } },
      } }),
      this.prisma.creatorApplication.findUnique({ where: { userId } }),
      this.prisma.liveRoom.findMany({ where: { hostUserId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, language: true, status: true, createdAt: true, endedAt: true } }),
      this.prisma.roomMessage.findMany({ where: { roomId: { in: roomIds } }, orderBy: { createdAt: "asc" }, include: { sender: { select: { id: true, nickname: true } }, room: { select: { id: true, title: true } } } }),
      this.prisma.roomSpeakerRequest.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, include: { room: { select: { id: true, title: true } } } }),
      this.prisma.roomGamePlayer.findMany({ where: { userId }, orderBy: { joinedAt: "asc" }, include: { answers: { orderBy: { roundNumber: "asc" } }, game: { include: { room: { select: { id: true, title: true } } } } } }),
      this.prisma.ledgerEntry.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      this.prisma.demoCreditGrant.findUnique({ where: { userId } }),
      this.prisma.virtualGift.findMany({ where: { senderId: userId }, orderBy: { createdAt: "asc" }, include: { recipient: { select: { id: true, nickname: true } }, room: { select: { id: true, title: true } } } }),
      this.prisma.virtualGift.findMany({ where: { recipientId: userId }, orderBy: { createdAt: "asc" }, include: { sender: { select: { id: true, nickname: true } }, room: { select: { id: true, title: true } } } }),
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    ]);

    const utcLocation = await withUtcLocationTimestamps(this.prisma, user);
    return {
      exportedAt: new Date().toISOString(),
      account: {
        ...user,
        dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
        manualLocationName: user.locationName?.trim() || null,
        locationDetectedAt: utcLocation.locationDetectedAt?.toISOString() ?? null,
        locationUpdatedAt: utcLocation.locationUpdatedAt?.toISOString() ?? null,
        fullName: user.fullName,
        lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
        offlineSinceAt: user.offlineSinceAt?.toISOString() ?? null,
        acceptedTermsAt: user.acceptedTermsAt.toISOString(),
        acceptedPrivacyAt: user.acceptedPrivacyAt?.toISOString() ?? null,
        ageSelfConfirmedAt: user.ageSelfConfirmedAt?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
      data: {
        sessions, calls: { initiated: initiatedCalls, received: receivedCalls },
        safety: { reportsFiled: submittedReports, reportsAboutYou: reportsAbout, blocksMade, blocksReceived },
        friendRequests: { sent: sentFriendRequests, received: receivedFriendRequests },
        conversations, creatorApplication, rooms: { hosted: hostedRooms, memberships, messages: roomMessages, speakerRequests, games: gameMemberships },
        wallet: { entries: ledgerEntries, demoCreditGrant, giftsSent, giftsReceived },
        notifications,
      },
    };
  }

  async deleteAccount(userId: string): Promise<{ deleted: true }> {
    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true, phoneE164: true } });
      if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Account was not found." });
      const application = await tx.creatorApplication.findUnique({ where: { userId }, select: { id: true } });
      if (application) {
        await tx.adminAuditLog.updateMany({
          where: { targetType: "CreatorApplication", targetId: application.id },
          data: { targetId: "redacted-account-deleted" },
        });
      }
      await tx.otpChallenge.deleteMany({ where: { phoneE164: user.phoneE164 } });
      // User-owned records and refresh sessions use cascading foreign keys.
      await tx.user.delete({ where: { id: user.id } });
    }, { isolationLevel: "Serializable" });
    return { deleted: true };
  }
}
