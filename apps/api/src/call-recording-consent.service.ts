import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import {
  CALL_RECORDING_CONSENT_PURPOSE,
  CALL_RECORDING_CONSENT_VERSION,
  CALL_RECORDING_INFRASTRUCTURE_READINESS,
  evaluateCallRecordingReadiness,
  type ConsentSnapshot,
} from "./call-recording-policy.js";

@Injectable()
export class CallRecordingConsentService {
  constructor(private readonly prisma: PrismaService) {}

  async getConsent(userId: string) {
    const user = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Account not found." });
    const latest = await this.prisma.callRecordingConsentEvent.findFirst({
      where: { userId },
      orderBy: { revision: "desc" },
      select: { action: true, version: true, purpose: true, createdAt: true },
    });
    const enabled = latest?.action === "GRANTED"
      && latest.version === CALL_RECORDING_CONSENT_VERSION
      && latest.purpose === CALL_RECORDING_CONSENT_PURPOSE;
    return {
      enabled,
      currentVersion: CALL_RECORDING_CONSENT_VERSION,
      purpose: CALL_RECORDING_CONSENT_PURPOSE,
      changedAt: latest?.createdAt.toISOString() ?? null,
    };
  }

  async grantConsent(userId: string, acceptedVersion: string, acceptedPurpose: string) {
    if (acceptedVersion !== CALL_RECORDING_CONSENT_VERSION || acceptedPurpose !== CALL_RECORDING_CONSENT_PURPOSE) {
      throw new BadRequestException({ code: "CALL_RECORDING_CONSENT_VERSION_STALE", message: "Review the current recording purpose before opting in." });
    }
    await this.appendConsentEvent(userId, "GRANTED");
    return this.getConsent(userId);
  }

  async revokeConsent(userId: string) {
    await this.appendConsentEvent(userId, "REVOKED");
    return this.getConsent(userId);
  }

  async readinessForCall(userId: string, callId: string) {
    const call = await this.prisma.callSession.findFirst({
      where: { id: callId, OR: [{ initiatorId: userId }, { receiverId: userId }] },
      select: {
        status: true,
        initiatorId: true,
        receiverId: true,
        initiator: { select: { id: true, callRecordingConsentEvents: { orderBy: { revision: "desc" }, take: 1, select: { action: true, version: true, purpose: true } } } },
        receiver: { select: { id: true, callRecordingConsentEvents: { orderBy: { revision: "desc" }, take: 1, select: { action: true, version: true, purpose: true } } } },
      },
    });
    if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    const participants = call.receiver && call.receiverId ? [call.initiator, call.receiver] : [call.initiator];
    const snapshots = participants.map((participant) => participant.callRecordingConsentEvents[0] as ConsentSnapshot | undefined ?? null);
    return evaluateCallRecordingReadiness({
      callStatus: call.status,
      participants: participants.map((participant, index) => ({ userId: participant.id, consent: snapshots[index] ?? null })),
      infrastructure: CALL_RECORDING_INFRASTRUCTURE_READINESS,
    });
  }

  private async appendConsentEvent(userId: string, action: "GRANTED" | "REVOKED"): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`);
      const user = await tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
      if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Account not found." });
      const latest = await tx.callRecordingConsentEvent.findFirst({ where: { userId }, orderBy: { revision: "desc" }, select: { revision: true } });
      await tx.callRecordingConsentEvent.create({ data: {
        userId,
        revision: (latest?.revision ?? 0) + 1,
        action,
        version: CALL_RECORDING_CONSENT_VERSION,
        purpose: CALL_RECORDING_CONSENT_PURPOSE,
      } });
    });
  }
}
