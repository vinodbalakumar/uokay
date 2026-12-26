import { jest } from "@jest/globals";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { InvalidNativePushTokenError, NativePushDispatcher, NativePushService, NativePushTokenVault } from "./native-push.service.js";
import type { NativePushEvent } from "@prisma/client";
import type { PrismaService } from "./prisma.service.js";
import { configuration } from "./config.js";

const userId = "5bb76bc6-346a-4e80-9796-2f195e77e2f7";
const otherUserId = "0bdc2ab1-8aca-4ff8-a6b3-e1c2e1e1fc38";
const sessionId = "83e77318-daa3-44eb-bb86-eed259531914";
const installationId = "183814bf-15ed-4d09-984f-e461d79a7523";
const encryptionKey = Buffer.alloc(32, 17).toString("base64");
const token = `fcm-token-${"a".repeat(44)}`;
const input = { provider: "FCM" as const, environment: "DEVELOPMENT" as const, token, authorizedEvents: ["INCOMING_CALL"] as NativePushEvent[] };

function registrationFixture(options: { preference?: boolean; sameToken?: unknown; sameInstallation?: unknown } = {}) {
  const calls: Array<{ method: string; args: unknown }> = [];
  const tx = {
    refreshSession: { findFirst: async (args: unknown) => { calls.push({ method: "session.findFirst", args }); return { id: sessionId }; } },
    user: { findFirst: async (args: unknown) => { calls.push({ method: "user.findFirst", args }); return { notifyFavouriteOnline: options.preference ?? true }; } },
    nativePushRegistration: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) => {
        calls.push({ method: "registration.findUnique", args: where });
        return "tokenHash" in where ? options.sameToken ?? null : options.sameInstallation ?? null;
      },
      update: async (args: unknown) => { calls.push({ method: "registration.update", args }); return {}; },
      create: async (args: unknown) => { calls.push({ method: "registration.create", args }); return { id: "registration-1" }; },
    },
  };
  const prisma = {
    $transaction: async <T>(operation: (client: typeof tx) => Promise<T>) => operation(tx),
    nativePushRegistration: { deleteMany: async (args: unknown) => { calls.push({ method: "registration.deleteMany", args }); return { count: 1 }; } },
  };
  return { prisma: prisma as unknown as PrismaService, calls };
}

describe("NativePushService", () => {
  it("encrypts provider tokens and stores only a stable hash and ciphertext", async () => {
    const fixture = registrationFixture();
    const service = new NativePushService(fixture.prisma, encryptionKey);
    const response = await service.register(userId, sessionId, installationId, input);
    expect(response).toEqual({ registered: true, registrationId: "registration-1" });
    expect(JSON.stringify(response)).not.toContain(token);
    const create = fixture.calls.find(({ method }) => method === "registration.create")?.args as { data: Record<string, unknown> };
    expect(create.data.tokenHash).toMatch(/^[a-f\d]{64}$/);
    expect(create.data.tokenCiphertext).not.toBe(token);
    expect(JSON.stringify(create)).not.toContain(token);
    expect(new NativePushTokenVault(encryptionKey).decrypt(create.data as never)).toBe(token);
  });

  it("requires an existing favourite alert preference before authorizing favourite delivery", async () => {
    const fixture = registrationFixture({ preference: false });
    const service = new NativePushService(fixture.prisma, encryptionKey);
    await expect(service.register(userId, sessionId, installationId, { ...input, authorizedEvents: ["FAVOURITE_AVAILABLE"] })).rejects.toBeInstanceOf(ForbiddenException);
    expect(fixture.calls.some(({ method }) => method === "registration.create")).toBe(false);
  });

  it("rejects a token already owned by another account or installation", async () => {
    const fixture = registrationFixture({ sameToken: { id: "existing", userId: otherUserId, installationId, provider: "FCM", environment: "DEVELOPMENT" } });
    const service = new NativePushService(fixture.prisma, encryptionKey);
    await expect(service.register(userId, sessionId, installationId, input)).rejects.toBeInstanceOf(ConflictException);
    expect(fixture.calls.some(({ method }) => method === "registration.create" || method === "registration.update")).toBe(false);
  });

  it("rotates credentials idempotently for the same authenticated account, installation and provider", async () => {
    const fixture = registrationFixture({
      sameToken: { id: "registration-1", userId, installationId, provider: "FCM", environment: "DEVELOPMENT" },
      sameInstallation: { id: "registration-1" },
    });
    const service = new NativePushService(fixture.prisma, encryptionKey);
    await expect(service.register(userId, sessionId, installationId, input)).resolves.toEqual({ registered: true, registrationId: "registration-1" });
    const update = fixture.calls.find(({ method }) => method === "registration.update")?.args as { where: { id: string }; data: { sessionId: string } };
    expect(update.where.id).toBe("registration-1");
    expect(update.data.sessionId).toBe(sessionId);
  });

  it("fails closed when token encryption is not configured", async () => {
    const fixture = registrationFixture();
    const service = new NativePushService(fixture.prisma, null);
    await expect(service.register(userId, sessionId, installationId, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fixture.calls).toHaveLength(0);
  });

  it("rejects malformed installation IDs and provider tokens", async () => {
    const fixture = registrationFixture();
    const service = new NativePushService(fixture.prisma, encryptionKey);
    await expect(service.register(userId, sessionId, "install-a", input)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.register(userId, sessionId, installationId, { ...input, provider: "APNS", token: "not-an-apns-token" })).rejects.toBeInstanceOf(BadRequestException);
    expect(fixture.calls).toHaveLength(0);
  });

  it("unregisters only the authenticated session's installation", async () => {
    const fixture = registrationFixture();
    const service = new NativePushService(fixture.prisma, encryptionKey);
    await expect(service.unregister(userId, sessionId, installationId)).resolves.toEqual({ removed: 1 });
    expect(fixture.calls).toContainEqual({ method: "registration.deleteMany", args: { where: { userId, sessionId, installationId } } });
  });
});

describe("NativePushDispatcher", () => {
  it("sends nothing and avoids token reads when no provider is configured", async () => {
    const findUnique = jest.fn();
    const findMany = jest.fn();
    const prisma = { user: { findFirst: findUnique }, nativePushRegistration: { findMany } } as unknown as PrismaService;
    const dispatcher = new NativePushDispatcher(prisma, undefined, encryptionKey);
    await expect(dispatcher.dispatch(userId, "INCOMING_CALL", { route: "call", callId: "11111111-1111-4111-8111-111111111111" }, "event-1", sessionId)).resolves.toEqual({ status: "NOT_CONFIGURED", delivered: 0, removed: 0, failed: 0 });
    expect(findUnique).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });

  it("keeps favourite notifications disabled when the existing preference is off", async () => {
    const send = jest.fn(async () => undefined);
    const findMany = jest.fn();
    const prisma = {
      user: { findFirst: async () => ({ notifyFavouriteOnline: false }) },
      nativePushRegistration: { findMany },
    } as unknown as PrismaService;
    const dispatcher = new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey);
    await expect(dispatcher.dispatch(userId, "FAVOURITE_AVAILABLE", { route: "favourites" }, "event-2")).resolves.toEqual({ status: "NOT_AUTHORIZED", delivered: 0, removed: 0, failed: 0 });
    expect(findMany).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends only to a registration authorized for that exact event", async () => {
    const encrypted = new NativePushTokenVault(encryptionKey).encrypt(token);
    const findMany = jest.fn(async () => [{ id: "favourite-registration", provider: "FCM", environment: "DEVELOPMENT", ...encrypted, encryptionVersion: 1 }]);
    const send = jest.fn(async () => undefined);
    const prisma = {
      user: { findFirst: async () => ({ notifyFavouriteOnline: true }) },
      nativePushRegistration: { findMany },
    } as unknown as PrismaService;
    const dispatcher = new NativePushDispatcher(prisma, { supports: (provider) => provider === "FCM", send }, encryptionKey);
    await expect(dispatcher.dispatch(userId, "FAVOURITE_AVAILABLE", { route: "favourites" }, "event-5")).resolves.toEqual({ status: "DELIVERED", delivered: 1, removed: 0, failed: 0 });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId, authorizedEvents: { has: "FAVOURITE_AVAILABLE" } }) }));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ provider: "FCM", environment: "DEVELOPMENT", event: "FAVOURITE_AVAILABLE", payload: { route: "favourites" } }));
  });

  it("removes invalid provider tokens without logging or exposing their value", async () => {
    const encrypted = new NativePushTokenVault(encryptionKey).encrypt(token);
    const findMany = jest.fn(async () => [{ id: "push-registration-1", userId, sessionId, installationId, tokenHash:"exact-old-hash", provider: "FCM", environment: "DEVELOPMENT", ...encrypted, encryptionVersion: 1 }]);
    const deleteMany = jest.fn(async () => ({ count: 1 }));
    const prisma = {
      user: { findFirst: async () => ({ notifyFavouriteOnline: true }) },
      nativePushRegistration: { findMany, deleteMany },
    } as unknown as PrismaService;
    const send = jest.fn(async () => { throw new InvalidNativePushTokenError(); });
    const dispatcher = new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey);
    await expect(dispatcher.dispatch(userId, "INCOMING_CALL", { route: "call", callId: "11111111-1111-4111-8111-111111111111" }, "event-3", sessionId)).resolves.toEqual({ status: "FAILED", delivered: 0, removed: 1, failed: 1 });
    expect(deleteMany).toHaveBeenCalledWith({ where: { id: "push-registration-1", userId, sessionId, installationId, tokenHash:"exact-old-hash" } });
    expect(JSON.stringify(deleteMany.mock.calls)).not.toContain(token);
  });

  it("rejects data payloads that could include names, phone numbers or other unapproved fields", async () => {
    const send = jest.fn(async () => undefined);
    const prisma = {
      user: { findFirst: async () => ({ notifyFavouriteOnline: true }) },
      nativePushRegistration: { findMany: jest.fn() },
    } as unknown as PrismaService;
    const dispatcher = new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey);
    await expect(dispatcher.dispatch(userId, "FAVOURITE_AVAILABLE", { route: "favourites", nickname: "Synthetic name" }, "event-4")).resolves.toMatchObject({ status: "NOT_AUTHORIZED" });
    expect(send).not.toHaveBeenCalled();
  });

  it("leaves durable deliveries pending without provider configuration", async () => {
    const transaction = jest.fn();
    const prisma = { $transaction: transaction } as unknown as PrismaService;
    const dispatcher = new NativePushDispatcher(prisma, undefined, encryptionKey);
    await expect(dispatcher.processDueDeliveries()).resolves.toBe(0);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("claims and sends only an eligible favourite delivery, then marks it delivered", async () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    const encrypted = new NativePushTokenVault(encryptionKey).encrypt(token);
    const delivery = {
      id: "delivery-1", event: "FAVOURITE_AVAILABLE", attempts: 1, recipientUserId: userId,
      idempotencyKey: "native:notification:registration", payload: { route: "favourites" },
      registration: {
        id: "registration-1", userId, sessionId, tokenHash: "registration-token-hash", provider: "FCM", environment: "DEVELOPMENT", authorizedEvents: ["FAVOURITE_AVAILABLE"],
        session: { id: sessionId, revokedAt: null, expiresAt: null }, user: { id: userId, status: "ACTIVE", notifyFavouriteOnline: true },
        ...encrypted, encryptionVersion: 1,
      },
      notification: { kind: "FAVOURITE_AVAILABLE", createdAt: now, sourceUser: { id: otherUserId, status: "ACTIVE", presencePreference: "ONLINE", offlineSinceAt: null, lastSeenAt: now } },
    };
    const send = jest.fn(async () => undefined);
    const update = jest.fn(async () => ({}));
    const prisma = {
      $transaction: async (operation: (tx: unknown) => unknown) => operation({ $queryRaw: async () => [{ id: delivery.id }] }),
      nativePushDelivery: { findUnique: async () => delivery, update },
      nativePushRegistration: { findFirst: async () => ({ id: "registration-1", tokenHash: "registration-token-hash" }) },
      userFavourite: { findFirst: async () => ({ id: "favourite-1" }) },
      userBlock: { findFirst: async () => null },
      callSession: { findFirst: async () => null },
    } as unknown as PrismaService;
    const dispatcher = new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey);
    await expect(dispatcher.processDueDeliveries(10, now)).resolves.toBe(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ event: "FAVOURITE_AVAILABLE", payload: { route: "favourites" }, idempotencyKey: delivery.idempotencyKey }));
    expect(update).toHaveBeenCalledWith({ where: { id: delivery.id }, data: { status: "DELIVERED", sentAt: now, leaseUntil: null, lastErrorCode: null } });
  });

  it("cancels a queued favourite delivery when either side has blocked the other", async () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    const encrypted = new NativePushTokenVault(encryptionKey).encrypt(token);
    const delivery = {
      id: "delivery-blocked", event: "FAVOURITE_AVAILABLE", attempts: 1, recipientUserId: userId, idempotencyKey: "blocked-event", payload: { route: "favourites" },
      registration: { id: "registration-1", userId, sessionId, tokenHash: "registration-token-hash", provider: "FCM", environment: "DEVELOPMENT", authorizedEvents: ["FAVOURITE_AVAILABLE"], session: { id: sessionId, revokedAt: null, expiresAt: null }, user: { id: userId, status: "ACTIVE", notifyFavouriteOnline: true }, ...encrypted, encryptionVersion: 1 },
      notification: { kind: "FAVOURITE_AVAILABLE", createdAt: now, sourceUser: { id: otherUserId, status: "ACTIVE", presencePreference: "ONLINE", offlineSinceAt: null, lastSeenAt: now } },
    };
    const send = jest.fn(async () => undefined);
    const update = jest.fn(async () => ({}));
    const prisma = {
      $transaction: async (operation: (tx: unknown) => unknown) => operation({ $queryRaw: async () => [{ id: delivery.id }] }),
      nativePushDelivery: { findUnique: async () => delivery, update },
      nativePushRegistration: { findFirst: async () => ({ id: "registration-1", tokenHash: "registration-token-hash" }) },
      userFavourite: { findFirst: async () => ({ id: "favourite-1" }) },
      userBlock: { findFirst: async () => ({ id: "block-1" }) }, callSession: { findFirst: async () => null },
    } as unknown as PrismaService;
    const dispatcher = new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey);
    await dispatcher.processDueDeliveries(10, now);
    expect(send).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ where: { id: delivery.id }, data: expect.objectContaining({ status: "CANCELLED", lastErrorCode: "BLOCKED" }) });
  });

  it("rechecks that the exact session-bound installation remains registered immediately before provider send", async () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    const encrypted = new NativePushTokenVault(encryptionKey).encrypt(token);
    const delivery = {
      id: "delivery-revoked", event: "FAVOURITE_AVAILABLE", attempts: 1, recipientUserId: userId, idempotencyKey: "revoked-event", payload: { route: "favourites" },
      registration: { id: "registration-1", userId, sessionId, tokenHash: "registration-token-hash", provider: "FCM", environment: "DEVELOPMENT", authorizedEvents: ["FAVOURITE_AVAILABLE"], session: { id: sessionId, revokedAt: null, expiresAt: null }, user: { id: userId, status: "ACTIVE", notifyFavouriteOnline: true }, ...encrypted, encryptionVersion: 1 },
      notification: { kind: "FAVOURITE_AVAILABLE", createdAt: now, sourceUser: { id: otherUserId, status: "ACTIVE", presencePreference: "ONLINE", offlineSinceAt: null, lastSeenAt: now } },
    };
    const update = jest.fn(async () => ({}));
    const prisma = {
      $transaction: async (operation: (tx: unknown) => unknown) => operation({ $queryRaw: async () => [{ id: delivery.id }] }),
      nativePushDelivery: { findUnique: async () => delivery, update },
      nativePushRegistration: { findFirst: async () => null },
      userFavourite: { findFirst: async () => ({ id: "favourite-1" }) },
      userBlock: { findFirst: async () => null }, callSession: { findFirst: async () => null },
    } as unknown as PrismaService;
    const send = jest.fn(async () => undefined);
    const dispatcher = new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey);
    await dispatcher.processDueDeliveries(10, now);
    expect(send).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ where: { id: delivery.id }, data: expect.objectContaining({ status: "CANCELLED", lastErrorCode: "REGISTRATION_REVOKED" }) });
  });

  it("schedules bounded retry with generic error state and no private provider response", async () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    const encrypted = new NativePushTokenVault(encryptionKey).encrypt(token);
    const delivery = {
      id: "delivery-retry", event: "FAVOURITE_AVAILABLE", attempts: 1, recipientUserId: userId, idempotencyKey: "retry-event", payload: { route: "favourites" },
      registration: { id: "registration-1", userId, sessionId, tokenHash: "registration-token-hash", provider: "FCM", environment: "DEVELOPMENT", authorizedEvents: ["FAVOURITE_AVAILABLE"], session: { id: sessionId, revokedAt: null, expiresAt: null }, user: { id: userId, status: "ACTIVE", notifyFavouriteOnline: true }, ...encrypted, encryptionVersion: 1 },
      notification: { kind: "FAVOURITE_AVAILABLE", createdAt: now, sourceUser: { id: otherUserId, status: "ACTIVE", presencePreference: "ONLINE", offlineSinceAt: null, lastSeenAt: now } },
    };
    const update = jest.fn(async () => ({}));
    const prisma = {
      $transaction: async (operation: (tx: unknown) => unknown) => operation({ $queryRaw: async () => [{ id: delivery.id }] }),
      nativePushDelivery: { findUnique: async () => delivery, update },
      nativePushRegistration: { findFirst: async () => ({ id: "registration-1", tokenHash: "registration-token-hash" }) },
      userFavourite: { findFirst: async () => ({ id: "favourite-1" }) },
      userBlock: { findFirst: async () => null }, callSession: { findFirst: async () => null },
    } as unknown as PrismaService;
    const send = jest.fn(async () => { throw new Error("provider body with private details"); });
    const dispatcher = new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey);
    await dispatcher.processDueDeliveries(10, now);
    expect(update).toHaveBeenCalledWith({ where: { id: delivery.id }, data: { status: "RETRY", availableAt: new Date(now.getTime() + 15_000), leaseUntil: null, lastErrorCode: "PROVIDER_RETRYABLE" } });
    expect(JSON.stringify(update.mock.calls)).not.toContain("private details");
  });
});

describe("Committed incoming call push", () => {
  const callId = "11111111-1111-4111-8111-111111111111";
  const now = new Date("2026-12-25T00:00:00Z");
  let enabled = false;
  beforeEach(() => { enabled = configuration.nativeIncomingCallPushEnabled; configuration.nativeIncomingCallPushEnabled = true; });
  afterEach(() => { configuration.nativeIncomingCallPushEnabled = enabled; });
  function fixture(ringing: boolean, blocked: boolean) {
    const findCall = jest.fn(async () => ringing ? { id: callId, initiatorId: otherUserId, receiverId: userId } : null);
    const findBlock = jest.fn(async () => blocked ? { id: "block" } : null);
    const send = jest.fn(async () => undefined);
    const encrypted = new NativePushTokenVault(encryptionKey).encrypt(token);
    const findRegistrations = jest.fn(async () => [{ id: "incoming-registration", provider: "FCM", environment: "DEVELOPMENT", ...encrypted, encryptionVersion: 1 }]);
    const prisma = {
      callSession: { findFirst: findCall }, userBlock: { findFirst: findBlock },
      user: { findFirst: async () => ({ notifyFavouriteOnline: false }) },
      nativePushRegistration: { findMany: findRegistrations },
    } as unknown as PrismaService;
    return { dispatcher: new NativePushDispatcher(prisma, { supports: () => true, send }, encryptionKey), findCall, findBlock, send, findRegistrations };
  }
  it("fails closed if the explicit incoming-call gate is off", async () => {
    configuration.nativeIncomingCallPushEnabled = false;
    const f = fixture(true, false);
    await f.dispatcher.notifyCommittedIncomingCall(callId, now);
    expect(f.findCall).not.toHaveBeenCalled();
    expect(f.send).not.toHaveBeenCalled();
  });
  it("targets the actual eligible receiver with generic data after rechecking ring and block", async () => {
    const f = fixture(true, false);
    await f.dispatcher.notifyCommittedIncomingCall(callId, now);
    expect(f.findCall).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: callId, status: "RINGING", createdAt: { gt: new Date(now.getTime()-60_000) } }) }));
    expect(f.findRegistrations).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId, authorizedEvents: { has: "INCOMING_CALL" } }) }));
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ event: "INCOMING_CALL", payload: { route: "call", callId }, idempotencyKey: "incoming:"+callId+":incoming-registration" }));
  });
  it.each([[false,false],[true,true]])("does not send for expired or blocked calls", async (ringing, blocked) => {
    const f = fixture(ringing, blocked);
    await f.dispatcher.notifyCommittedIncomingCall(callId, now);
    expect(f.findRegistrations).not.toHaveBeenCalled();
    expect(f.send).not.toHaveBeenCalled();
  });
});
