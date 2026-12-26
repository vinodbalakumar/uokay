import { createHash } from "node:crypto";
import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { configuration } from "./config.js";
import { NativePushTokenVault, type NativePushProvider } from "./native-push.service.js";
import { PrismaService } from "./prisma.service.js";
import { calculateAge } from "./users.js";

export type QaNativePushSettings = {
  nodeEnv: string;
  enabled: boolean;
  ownerAdminId: string | null;
  targetUserId: string | null;
  targetInstallationId: string | null;
  fcmProjectId: string | null;
};

const UUID = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const AUDIT_ACTION = "QA_FCM_ONE_SHOT_TEST";
const AUDIT_TARGET_TYPE = "QA_NATIVE_PUSH_INSTALLATION";

function configuredSettings(): QaNativePushSettings {
  return {
    nodeEnv: configuration.nodeEnv,
    enabled: configuration.qaNativePushEnabled,
    ownerAdminId: configuration.qaNativePushOwnerAdminId,
    targetUserId: configuration.qaNativePushTargetUserId,
    targetInstallationId: configuration.qaNativePushTargetInstallationId,
    fcmProjectId: configuration.nativePushFcmProjectId,
  };
}

@Injectable()
export class QaNativePushService {
  private readonly vault: NativePushTokenVault;
  private readonly settings: QaNativePushSettings;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject("QA_NATIVE_PUSH_PROVIDER") private readonly provider?: NativePushProvider,
    @Optional() @Inject("NATIVE_PUSH_TOKEN_ENCRYPTION_KEY") encodedKey?: string | null,
    @Optional() @Inject("QA_NATIVE_PUSH_SETTINGS") settings?: QaNativePushSettings,
  ) {
    this.vault = new NativePushTokenVault(encodedKey ?? configuration.nativePushTokenEncryptionKey);
    this.settings = settings ?? configuredSettings();
  }

  async sendOneShot(adminId: string): Promise<{ status: "PROVIDER_ACCEPTED" }> {
    const gate = this.settings;
    if (!gate.enabled || gate.nodeEnv !== "development" || gate.fcmProjectId !== "uokay-qa" ||
      !gate.ownerAdminId || !gate.targetUserId || !gate.targetInstallationId ||
      !UUID.test(gate.ownerAdminId) || !UUID.test(gate.targetUserId) || !UUID.test(gate.targetInstallationId)) {
      throw new NotFoundException({ code: "QA_PUSH_UNAVAILABLE", message: "The QA notification test is unavailable." });
    }
    if (adminId !== gate.ownerAdminId) {
      throw new ForbiddenException({ code: "QA_PUSH_OWNER_REQUIRED", message: "The QA notification test is unavailable." });
    }
    if (!this.provider?.supports("FCM", "DEVELOPMENT") || !this.vault.configured) {
      throw new ServiceUnavailableException({ code: "QA_PUSH_UNAVAILABLE", message: "The QA notification test is unavailable." });
    }

    const targetUserId = gate.targetUserId;
    const targetInstallationId = gate.targetInstallationId;
    const now = new Date();
    const targetHash = createHash("sha256").update(`${targetUserId}:${targetInstallationId}`).digest("hex");
    const claimed = await this.prisma.$transaction(async (tx) => {
      // Serialize retries across API instances, then durably claim this exact
      // installation before contacting FCM. A failed attempt remains one-shot.
      const lockKey = `uokay-qa-fcm:${targetHash}`;
      await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
      const existing = await tx.adminAuditLog.findFirst({
        where: { action: AUDIT_ACTION, targetType: AUDIT_TARGET_TYPE, targetId: targetHash },
        select: { id: true },
      });
      if (existing) throw new ConflictException({ code: "QA_PUSH_ALREADY_ATTEMPTED", message: "The one-time QA notification has already been attempted." });

      const target = await tx.user.findFirst({
        where: { id: targetUserId, status: "ACTIVE", qaTestAccount: true, acceptedPrivacyAt: { not: null } },
        select: { id: true, dateOfBirth: true },
      });
      if (!target || !target.dateOfBirth || calculateAge(target.dateOfBirth, now) < 18) {
        throw new ForbiddenException({ code: "QA_PUSH_TARGET_UNAVAILABLE", message: "The QA notification test is unavailable." });
      }
      const registrations = await tx.nativePushRegistration.findMany({
        where: {
          userId: target.id,
          installationId: targetInstallationId,
          provider: "FCM",
          environment: "DEVELOPMENT",
          authorizedEvents: { isEmpty: false },
          session: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        },
        take: 2,
        select: {
          id: true, userId: true, sessionId: true, installationId: true, provider: true, environment: true,
          authorizedEvents: true, tokenHash: true, tokenCiphertext: true, tokenNonce: true, tokenTag: true, encryptionVersion: true,
          session: { select: { revokedAt: true, expiresAt: true } },
        },
      });
      if (registrations.length !== 1) {
        throw new ForbiddenException({ code: "QA_PUSH_TARGET_UNAVAILABLE", message: "The QA notification test is unavailable." });
      }
      const registration = registrations[0]!;
      if (registration.userId !== targetUserId || registration.installationId !== targetInstallationId ||
        registration.provider !== "FCM" || registration.environment !== "DEVELOPMENT" ||
        registration.authorizedEvents.length === 0 || registration.session.revokedAt !== null ||
        (registration.session.expiresAt !== null && registration.session.expiresAt <= now)) {
        throw new ForbiddenException({ code: "QA_PUSH_TARGET_UNAVAILABLE", message: "The QA notification test is unavailable." });
      }
      const audit = await tx.adminAuditLog.create({
        data: {
          adminId,
          action: AUDIT_ACTION,
          targetType: AUDIT_TARGET_TYPE,
          targetId: targetHash,
          metadata: { provider: "FCM", environment: "DEVELOPMENT", outcome: "CLAIMED" },
        },
        select: { id: true },
      });
      return { auditId: audit.id, registration };
    });

    try {
      await this.provider.send({
        provider: "FCM",
        environment: "DEVELOPMENT",
        token: this.vault.decrypt(claimed.registration),
        event: "QA_TEST",
        payload: { route: "home" },
        idempotencyKey: `qa-fcm-test:${targetHash}`,
        expiresAt: new Date(now.getTime() + 60_000),
      });
      await this.prisma.adminAuditLog.update({
        where: { id: claimed.auditId },
        data: { metadata: { provider: "FCM", environment: "DEVELOPMENT", outcome: "PROVIDER_ACCEPTED" } },
      });
      return { status: "PROVIDER_ACCEPTED" };
    } catch {
      await this.prisma.adminAuditLog.update({
        where: { id: claimed.auditId },
        data: { metadata: { provider: "FCM", environment: "DEVELOPMENT", outcome: "PROVIDER_FAILED" } },
      }).catch(() => undefined);
      throw new ServiceUnavailableException({ code: "QA_PUSH_SEND_FAILED", message: "The one-time QA notification could not be sent." });
    }
  }
}
