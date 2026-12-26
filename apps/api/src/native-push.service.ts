import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, OnModuleDestroy, OnModuleInit, Optional, ServiceUnavailableException } from "@nestjs/common";
import { Prisma, type NativePushDeliveryStatus, type NativePushEnvironment, type NativePushEvent, type NativePushProvider as ProviderName } from "@prisma/client";
import { processDirectRingPush } from "./incoming-call-outbox.js";
import { grantBackgroundLease, revokeBackgroundLease } from "./background-call-lease.service.js";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";
import type { NativePushSendEvent } from "./native-push.providers.js";

export const NATIVE_PUSH_PROVIDER = Symbol("NATIVE_PUSH_PROVIDER");

export interface NativePushProvider {
  supports(provider: ProviderName, environment: NativePushEnvironment): boolean;
  send(input: { provider: ProviderName; environment: NativePushEnvironment; token: string; event: NativePushSendEvent; payload: Readonly<Record<string, string>>; idempotencyKey: string; expiresAt?: Date }): Promise<void>;
}

export class InvalidNativePushTokenError extends Error {
  constructor() { super("The provider rejected a device token."); this.name = "InvalidNativePushTokenError"; }
}

/** A late invalid-token response must not revoke a newly rotated token/session. */
export function exactPushTokenBinding(row:{id:string;userId:string;sessionId:string;installationId:string;tokenHash:string}) {
  return {id:row.id,userId:row.userId,sessionId:row.sessionId,installationId:row.installationId,tokenHash:row.tokenHash};
}

export type NativePushRegistrationInput = {
  provider: ProviderName;
  environment: NativePushEnvironment;
  token: string;
  authorizedEvents: NativePushEvent[];
};

export class NativePushTokenVault {
  private readonly key: Buffer | null;

  constructor(encodedKey: string | null | undefined) {
    const decoded = encodedKey ? Buffer.from(encodedKey, "base64") : Buffer.alloc(0);
    this.key = decoded.length === 32 && decoded.toString("base64") === encodedKey ? decoded : null;
  }

  get configured(): boolean { return this.key !== null; }

  encrypt(token: string): { tokenCiphertext: string; tokenNonce: string; tokenTag: string } {
    if (!this.key) throw new ServiceUnavailableException({ code: "PUSH_REGISTRATION_UNAVAILABLE", message: "Device notifications are not configured." });
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, nonce);
    const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    return { tokenCiphertext: ciphertext.toString("base64"), tokenNonce: nonce.toString("base64"), tokenTag: cipher.getAuthTag().toString("base64") };
  }

  decrypt(row: { tokenCiphertext: string; tokenNonce: string; tokenTag: string; encryptionVersion: number }): string {
    if (!this.key || row.encryptionVersion !== 1) throw new ServiceUnavailableException({ code: "PUSH_DELIVERY_UNAVAILABLE", message: "Device notifications are not configured." });
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(row.tokenNonce, "base64"));
    decipher.setAuthTag(Buffer.from(row.tokenTag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(row.tokenCiphertext, "base64")), decipher.final()]).toString("utf8");
  }
}

@Injectable()
export class NativePushService {
  private readonly vault: NativePushTokenVault;

  constructor(private readonly prisma: PrismaService, @Optional() @Inject("NATIVE_PUSH_TOKEN_ENCRYPTION_KEY") encodedKey?: string | null, @Optional() @Inject(NATIVE_PUSH_PROVIDER) private readonly leaseProvider?: NativePushProvider) {
    this.vault = new NativePushTokenVault(encodedKey ?? configuration.nativePushTokenEncryptionKey);
  }

  async register(userId: string, sessionId: string, installationId: string, input: NativePushRegistrationInput): Promise<{ registered: true; registrationId: string }> {
    validateRegistration(installationId, input);
    if (!this.vault.configured) throw new ServiceUnavailableException({ code: "PUSH_REGISTRATION_UNAVAILABLE", message: "Device notifications are not configured." });
    return this.prisma.$transaction(async (tx) => {
      const [session, owner] = await Promise.all([
        tx.refreshSession.findFirst({ where: { id: sessionId, userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, select: { id: true } }),
        tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { notifyFavouriteOnline: true } }),
      ]);
      if (!session || !owner) throw new ForbiddenException({ code: "PUSH_SESSION_INVALID", message: "The active session could not be verified." });
      if (input.authorizedEvents.includes("FAVOURITE_AVAILABLE") && !owner.notifyFavouriteOnline) {
        throw new ForbiddenException({ code: "FAVOURITE_ALERTS_DISABLED", message: "Enable favourite online alerts before authorizing this device." });
      }

      const tokenHash = createHash("sha256").update(`${input.provider}:${input.environment}:`).update(input.token).digest("hex");
      const [sameToken, sameInstallation] = await Promise.all([
        tx.nativePushRegistration.findUnique({ where: { tokenHash }, select: { id: true, userId: true, installationId: true, provider: true, environment: true } }),
        tx.nativePushRegistration.findUnique({ where: { userId_installationId_provider_environment: { userId, installationId, provider: input.provider, environment: input.environment } }, select: { id: true } }),
      ]);
      if (sameToken && (sameToken.userId !== userId || sameToken.installationId !== installationId || sameToken.provider !== input.provider || sameToken.environment !== input.environment)) {
        throw new ConflictException({ code: "PUSH_TOKEN_ALREADY_BOUND", message: "This notification token is registered to another account or installation." });
      }

      const encrypted = this.vault.encrypt(input.token);
      let registrationId: string;
      if (sameInstallation) {
        registrationId = sameInstallation.id;
        await tx.nativePushRegistration.update({ where: { id: sameInstallation.id }, data: { sessionId, authorizedEvents: input.authorizedEvents, tokenHash, ...encrypted, encryptionVersion: 1 } });
      } else {
        registrationId = (await tx.nativePushRegistration.create({ data: { userId, sessionId, installationId, provider: input.provider, environment: input.environment, authorizedEvents: input.authorizedEvents, tokenHash, ...encrypted, encryptionVersion: 1 }, select: { id: true } })).id;
      }
      return { registered: true as const, registrationId };
    }).catch((error: unknown) => {
      if (isPrismaCode(error, "P2002")) throw new ConflictException({ code: "PUSH_TOKEN_ALREADY_BOUND", message: "This notification token is already registered." });
      throw error;
    });
  }

  async grantBackgroundCall(userId: string, sessionId: string, installationId: string, registrationId: string) {
    if (!this.vault.configured) throw new ServiceUnavailableException({ code: "PUSH_REGISTRATION_UNAVAILABLE", message: "Device notifications are not configured." });
    return this.prisma.$transaction(tx => grantBackgroundLease(tx, this.leaseProvider, userId, sessionId, installationId, registrationId));
  }

  async revokeBackgroundCall(userId: string, sessionId: string, installationId: string, registrationId: string) {
    return this.prisma.$transaction(tx => revokeBackgroundLease(tx, userId, sessionId, installationId, registrationId));
  }

  async unregister(userId: string, sessionId: string, installationId: string): Promise<{ removed: number }> {
    const result = await this.prisma.nativePushRegistration.deleteMany({ where: { userId, sessionId, installationId } });
    return { removed: result.count };
  }

}

@Injectable()
export class NativePushDispatcher implements OnModuleInit, OnModuleDestroy {
  private readonly vault: NativePushTokenVault;
  private workerTimer: ReturnType<typeof setInterval> | null = null;
  private processing = false;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(NATIVE_PUSH_PROVIDER) private readonly provider?: NativePushProvider,
    @Optional() @Inject("NATIVE_PUSH_TOKEN_ENCRYPTION_KEY") encodedKey?: string | null,
  ) {
    this.vault = new NativePushTokenVault(encodedKey ?? configuration.nativePushTokenEncryptionKey);
  }

  canDeliverIncomingTo(provider: ProviderName, environment: NativePushEnvironment): boolean {
    return this.vault.configured && Boolean(this.provider?.supports(provider, environment));
  }
  onModuleInit(): void {
    this.workerTimer = setInterval(() => { void this.processDueDeliveries().catch(() => undefined); }, 5_000);
    this.workerTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.workerTimer) clearInterval(this.workerTimer);
    this.workerTimer = null;
  }

  /** Claims with SKIP LOCKED, revalidates privacy and session state, and sends only when a real provider is configured. */
  async processDueDeliveries(limit = 20, now = new Date()): Promise<number> {
    if (!this.provider || !this.vault.configured || this.processing) return 0;
    this.processing = true;
    try {
      const batchSize = Math.max(1, Math.min(50, Math.floor(limit)));
      const leaseUntil = new Date(now.getTime() + 90_000);
      const claimed = await this.prisma.$transaction(async (tx) => tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        WITH due AS (
          SELECT "id" FROM "native_push_deliveries"
          WHERE (("status" IN ('PENDING'::"NativePushDeliveryStatus", 'RETRY'::"NativePushDeliveryStatus") AND "available_at" <= ${now})
            OR ("status" = 'PROCESSING'::"NativePushDeliveryStatus" AND "lease_until" < ${now}))
          ORDER BY "available_at", "created_at"
          FOR UPDATE SKIP LOCKED
          LIMIT ${batchSize}
        )
        UPDATE "native_push_deliveries" AS delivery
        SET "status" = 'PROCESSING'::"NativePushDeliveryStatus", "lease_until" = ${leaseUntil}, "attempts" = delivery."attempts" + 1, "updated_at" = ${now}
        FROM due
        WHERE delivery."id" = due."id"
        RETURNING delivery."id"
      `));
      for (const { id } of claimed) await this.processDelivery(id, now);
      await processDirectRingPush(this.prisma, this.provider, row => this.vault.decrypt(row));
      return claimed.length;
    } finally {
      this.processing = false;
    }
  }

  private async processDelivery(id: string, now: Date): Promise<void> {
    const delivery = await this.prisma.nativePushDelivery.findUnique({
      where: { id },
      include: {
        registration: { include: { session: true, user: { select: { id: true, status: true, notifyFavouriteOnline: true } } } },
        notification: { include: { sourceUser: { select: { id: true, status: true, presencePreference: true, offlineSinceAt: true, lastSeenAt: true } } } },
      },
    });
    if (!delivery || !delivery.registration || delivery.event !== "FAVOURITE_AVAILABLE" || delivery.notification.kind !== "FAVOURITE_AVAILABLE") {
      await this.finishDelivery(id, "CANCELLED", now, "NOT_ELIGIBLE");
      return;
    }
    const registration = delivery.registration;
    const session = registration.session;
    const owner = registration.user;
    const target = delivery.notification.sourceUser;
    const cutoff = new Date(now.getTime() - 5 * 60_000);
    const authorized = registration.userId === delivery.recipientUserId
      && owner.status === "ACTIVE" && owner.notifyFavouriteOnline
      && registration.authorizedEvents.includes(delivery.event)
      && !session.revokedAt && (!session.expiresAt || session.expiresAt > now)
      && target?.status === "ACTIVE" && target.presencePreference === "ONLINE"
      && target.offlineSinceAt === null && target.lastSeenAt !== null && target.lastSeenAt >= cutoff;
    if (!authorized || !target) {
      await this.finishDelivery(id, "CANCELLED", now, "NOT_ELIGIBLE");
      return;
    }
    const [favourite, blocked, busy] = await Promise.all([
      this.prisma.userFavourite.findFirst({ where: { ownerId: delivery.recipientUserId, targetId: target.id }, select: { id: true } }),
      this.prisma.userBlock.findFirst({ where: { OR: [{ blockerId: delivery.recipientUserId, blockedId: target.id }, { blockerId: target.id, blockedId: delivery.recipientUserId }] }, select: { id: true } }),
      this.prisma.callSession.findFirst({ where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] }, OR: [{ initiatorId: target.id }, { receiverId: target.id }] }, select: { id: true } }),
    ]);
    if (delivery.notification.createdAt < new Date(now.getTime() - 60 * 60_000)) {
      await this.finishDelivery(id, "EXPIRED", now, "EXPIRED");
      return;
    }
    if (!favourite || blocked || busy) {
      await this.finishDelivery(id, "CANCELLED", now, !favourite ? "NOT_FAVOURITED" : blocked ? "BLOCKED" : "BUSY");
      return;
    }
    if (!this.provider!.supports(registration.provider, registration.environment)) {
      await this.retryDelivery(id, delivery.attempts, now, "PROVIDER_UNAVAILABLE");
      return;
    }
    try {
      const currentRegistration = await this.prisma.nativePushRegistration.findFirst({
        where: {
          id: registration.id,
          userId: delivery.recipientUserId,
          sessionId: session.id,
          authorizedEvents: { has: delivery.event },
          session: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          user: { status: "ACTIVE", notifyFavouriteOnline: true },
        },
        select: { id: true, tokenHash: true },
      });
      if (!currentRegistration || currentRegistration.tokenHash !== registration.tokenHash) {
        await this.finishDelivery(id, "CANCELLED", now, "REGISTRATION_REVOKED");
        return;
      }
      const payload = delivery.payload as Record<string, string>;
      if (!isSafePayload(delivery.event, payload)) {
        await this.finishDelivery(id, "CANCELLED", now, "PAYLOAD_REJECTED");
        return;
      }
      await this.provider!.send({ provider: registration.provider, environment: registration.environment, token: this.vault.decrypt(registration), event: delivery.event, payload, idempotencyKey: delivery.idempotencyKey });
      await this.prisma.nativePushDelivery.update({ where: { id }, data: { status: "DELIVERED", sentAt: now, leaseUntil: null, lastErrorCode: null } });
    } catch (error) {
      if (error instanceof InvalidNativePushTokenError) {
        await this.prisma.nativePushRegistration.deleteMany({ where: exactPushTokenBinding(registration) });
        await this.finishDelivery(id, "CANCELLED", now, "INVALID_TOKEN");
      } else {
        await this.retryDelivery(id, delivery.attempts, now, "PROVIDER_RETRYABLE");
      }
    }
  }

  private async retryDelivery(id: string, attempts: number, now: Date, errorCode: string): Promise<void> {
    if (attempts >= 5) {
      await this.finishDelivery(id, "FAILED", now, errorCode);
      return;
    }
    const delayMs = Math.min(60 * 60_000, 15_000 * (2 ** Math.max(0, attempts - 1)));
    await this.prisma.nativePushDelivery.update({ where: { id }, data: { status: "RETRY", availableAt: new Date(now.getTime() + delayMs), leaseUntil: null, lastErrorCode: errorCode } });
  }

  private async finishDelivery(id: string, status: NativePushDeliveryStatus, now: Date, errorCode: string): Promise<void> {
    await this.prisma.nativePushDelivery.update({ where: { id }, data: { status, leaseUntil: null, lastErrorCode: errorCode } });
  }

  /** Only newly committed, still-ringing calls may wake an explicitly registered recipient. */
  async notifyCommittedIncomingCall(callId: string, now = new Date()): Promise<void> {
    if (!configuration.nativeIncomingCallPushEnabled || !this.provider || !this.vault.configured) return;
    const call = await this.prisma.callSession.findFirst({
      where: { id: callId, status: "RINGING", receiverId: { not: null }, createdAt: { gt: new Date(now.getTime() - 60_000) },
        initiator: { status: "ACTIVE" }, receiver: { status: "ACTIVE" } },
      select: { id: true, initiatorId: true, receiverId: true },
    });
    if (!call?.receiverId || call.receiverId === call.initiatorId) return;
    const blocked = await this.prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: call.initiatorId, blockedId: call.receiverId }, { blockerId: call.receiverId, blockedId: call.initiatorId }] },
      select: { id: true },
    });
    if (blocked) return;
    await this.dispatch(call.receiverId, "INCOMING_CALL", { route: "call", callId: call.id }, "incoming:" + call.id);
  }

  async dispatch(userId: string, event: NativePushEvent, payload: Readonly<Record<string, string>>, idempotencyKey: string, sessionId?: string): Promise<{ status: "DELIVERED" | "PARTIAL" | "FAILED" | "NOT_CONFIGURED" | "NOT_AUTHORIZED"; delivered: number; removed: number; failed: number }> {
    if (!this.provider || !this.vault.configured) return { status: "NOT_CONFIGURED", delivered: 0, removed: 0, failed: 0 };
    if (!isSafePayload(event, payload) || !idempotencyKey || idempotencyKey.length > 320) return { status: "NOT_AUTHORIZED", delivered: 0, removed: 0, failed: 0 };

    const owner = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { notifyFavouriteOnline: true } });
    if (!owner || (event === "FAVOURITE_AVAILABLE" && !owner.notifyFavouriteOnline)) return { status: "NOT_AUTHORIZED", delivered: 0, removed: 0, failed: 0 };
    const now = new Date();
    const rows = await this.prisma.nativePushRegistration.findMany({
      where: {
        userId,
        authorizedEvents: { has: event },
        ...(sessionId ? { sessionId } : {}),
        session: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      },
      select: { id: true, userId: true, sessionId: true, installationId: true, tokenHash: true, provider: true, environment: true, tokenCiphertext: true, tokenNonce: true, tokenTag: true, encryptionVersion: true },
    });
    if (!rows.length) return { status: "NOT_AUTHORIZED", delivered: 0, removed: 0, failed: 0 };

    let delivered = 0;
    let removed = 0;
    let failed = 0;
    for (const row of rows) {
      if (!this.provider.supports(row.provider, row.environment)) continue;
      try {
        await this.provider.send({ provider: row.provider, environment: row.environment, token: this.vault.decrypt(row), event, payload, idempotencyKey: `${idempotencyKey}:${row.id}` });
        delivered++;
      } catch (error) {
        if (error instanceof InvalidNativePushTokenError) {
          const result = await this.prisma.nativePushRegistration.deleteMany({ where: exactPushTokenBinding(row) });
          removed += result.count;
          failed++;
        } else failed++;
      }
    }
    if (delivered === 0 && removed === 0 && failed === 0) return { status: "NOT_CONFIGURED", delivered, removed, failed };
    const status = failed ? (delivered ? "PARTIAL" : "FAILED") : "DELIVERED";
    return { status, delivered, removed, failed };
  }
}

function isSafePayload(event: NativePushEvent, payload: Readonly<Record<string, string>>): boolean {
  const allowed = event === "FAVOURITE_AVAILABLE" ? new Set(["route"])
    : event === "SESSION_REPLACED" ? new Set(["route"])
    : new Set(["route", "callId"]);
  if (!payload || typeof payload !== "object" || Object.keys(payload).some((key) => !allowed.has(key))) return false;
  if (event === "FAVOURITE_AVAILABLE") return payload.route === "favourites";
  if (event === "SESSION_REPLACED") return payload.route === "login";
  return payload.route === "call" && typeof payload.callId === "string" && /^[a-f0-9-]{36}$/i.test(payload.callId);
}

function validateRegistration(installationId: string, input: NativePushRegistrationInput): void {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(installationId)) {
    throw new BadRequestException({ code: "PUSH_INSTALLATION_INVALID", message: "A valid installation ID is required." });
  }
  if (input.provider !== "FCM" && input.provider !== "APNS") throw new BadRequestException({ code: "PUSH_PROVIDER_INVALID", message: "The notification provider is invalid." });
  if (input.environment !== "DEVELOPMENT" && input.environment !== "PRODUCTION") throw new BadRequestException({ code: "PUSH_ENVIRONMENT_INVALID", message: "The notification environment is invalid." });
  if (typeof input.token !== "string" || input.token.length < 20 || input.token.length > 4096 || /\s|[\u0000-\u001f\u007f]/.test(input.token)) {
    throw new BadRequestException({ code: "PUSH_TOKEN_INVALID", message: "The notification token is invalid." });
  }
  if (input.provider === "APNS" && !/^[a-f\d]{64}$/i.test(input.token)) throw new BadRequestException({ code: "PUSH_TOKEN_INVALID", message: "The APNs token is invalid." });
  if (input.provider === "FCM" && !/^[A-Za-z0-9_.:-]{20,4096}$/.test(input.token)) throw new BadRequestException({ code: "PUSH_TOKEN_INVALID", message: "The FCM token is invalid." });
  const allowed = new Set<NativePushEvent>(["FAVOURITE_AVAILABLE", "INCOMING_CALL", "SESSION_REPLACED"]);
  if (!Array.isArray(input.authorizedEvents) || input.authorizedEvents.length < 1 || input.authorizedEvents.length > allowed.size || input.authorizedEvents.some((event) => !allowed.has(event)) || new Set(input.authorizedEvents).size !== input.authorizedEvents.length) {
    throw new BadRequestException({ code: "PUSH_AUTHORIZATION_INVALID", message: "Choose valid notification categories for this device." });
  }
}

function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as Prisma.PrismaClientKnownRequestError).code === code;
}
