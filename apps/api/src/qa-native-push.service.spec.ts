import { jest } from "@jest/globals";
import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { NativePushTokenVault, type NativePushProvider } from "./native-push.service.js";
import { QaNativePushService, type QaNativePushSettings } from "./qa-native-push.service.js";
import type { PrismaService } from "./prisma.service.js";

const adminId = "c4aab7d6-b1bf-4ab4-80d2-bb2fd923facc";
const userId = "4bb7ea64-29b9-4d97-af84-bce51c333003";
const installationId = "44791d40-1342-4b41-8f94-e14e986935e7";
const sessionId = "83e77318-daa3-44eb-bb86-eed259531914";
const token = `fcm-synthetic-${"a".repeat(40)}`;
const key = Buffer.alloc(32, 29).toString("base64");
const settings: QaNativePushSettings = {
  nodeEnv: "development", enabled: true, ownerAdminId: adminId, targetUserId: userId,
  targetInstallationId: installationId, fcmProjectId: "uokay-qa",
};

function fixture(options: {
  settings?: Partial<QaNativePushSettings>;
  target?: unknown;
  registrations?: unknown[];
  alreadyClaimed?: boolean;
  providerReady?: boolean;
  sendFails?: boolean;
} = {}) {
  const encrypted = new NativePushTokenVault(key).encrypt(token);
  const registration = {
    id: "registration-qa-1", userId, sessionId, installationId, provider: "FCM", environment: "DEVELOPMENT",
    authorizedEvents: ["INCOMING_CALL"], tokenHash: "a".repeat(64), ...encrypted, encryptionVersion: 1,
    session: { revokedAt: null, expiresAt: null },
  };
  const calls: Array<{ method: string; args: unknown }> = [];
  const auditRows = options.alreadyClaimed ? [{ id: "audit-existing" }] : [];
  const tx = {
    $queryRaw: async (query: unknown) => { calls.push({ method: "lock", args: query }); return []; },
    adminAuditLog: {
      findFirst: async (args: unknown) => { calls.push({ method: "audit.findFirst", args }); return auditRows[0] ?? null; },
      create: async (args: unknown) => { calls.push({ method: "audit.create", args }); return { id: "audit-claim" }; },
    },
    user: {
      findFirst: async (args: unknown) => { calls.push({ method: "user.findFirst", args }); return options.target === undefined ? { id: userId, dateOfBirth: new Date("1990-01-01T00:00:00.000Z") } : options.target; },
    },
    nativePushRegistration: {
      findMany: async (args: unknown) => { calls.push({ method: "registration.findMany", args }); return options.registrations ?? [registration]; },
    },
  };
  const prisma = {
    $transaction: async <T>(operation: (client: typeof tx) => Promise<T>) => operation(tx),
    adminAuditLog: { update: async (args: unknown) => { calls.push({ method: "audit.update", args }); return {}; } },
  };
  const send = jest.fn<NativePushProvider["send"]>(async () => {
    if (options.sendFails) throw new Error("synthetic provider failure");
  });
  const provider: NativePushProvider = { supports: () => options.providerReady !== false, send };
  const service = new QaNativePushService(prisma as unknown as PrismaService, provider, key, { ...settings, ...options.settings });
  return { service, calls, send, registration, prisma, provider };
}

describe("QaNativePushService", () => {
  it("sends once to the exact opted-in active QA FCM development installation", async () => {
    const f = fixture();
    await expect(f.service.sendOneShot(adminId)).resolves.toEqual({ status: "PROVIDER_ACCEPTED" });
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({
      provider: "FCM", environment: "DEVELOPMENT", token, event: "QA_TEST", payload: { route: "home" },
    }));
    const query = f.calls.find(({ method }) => method === "registration.findMany")?.args as { where: Record<string, unknown> };
    expect(query.where).toMatchObject({ userId, installationId, provider: "FCM", environment: "DEVELOPMENT", authorizedEvents: { isEmpty: false } });
    expect(query.where.session).toEqual({ revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: expect.any(Date) } }] });
    const targetQuery = f.calls.find(({ method }) => method === "user.findFirst")?.args as { where: Record<string, unknown> };
    expect(targetQuery.where).toMatchObject({ id: userId, status: "ACTIVE", qaTestAccount: true, acceptedPrivacyAt: { not: null } });
    expect(JSON.stringify(f.calls)).not.toContain(token);
  });

  it("fails closed when the flag is off or the runtime is production", async () => {
    for (const patch of [{ enabled: false }, { nodeEnv: "production" }]) {
      const f = fixture({ settings: patch });
      await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(NotFoundException);
      expect(f.calls).toHaveLength(0);
      expect(f.send).not.toHaveBeenCalled();
    }
  });

  it("requires the exact owner admin and the exact QA Firebase project", async () => {
    const wrongOwner = fixture();
    await expect(wrongOwner.service.sendOneShot("1a28cbbf-390c-4786-a58f-973c864685c2")).rejects.toBeInstanceOf(ForbiddenException);
    expect(wrongOwner.calls).toHaveLength(0);
    const wrongProject = fixture({ settings: { fcmProjectId: "another-project" } });
    await expect(wrongProject.service.sendOneShot(adminId)).rejects.toBeInstanceOf(NotFoundException);
    expect(wrongProject.calls).toHaveLength(0);
  });

  it("does not inspect registrations without provider and token-encryption readiness", async () => {
    const f = fixture({ providerReady: false });
    await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(f.calls).toHaveLength(0);
    expect(f.send).not.toHaveBeenCalled();
    const noKey = new QaNativePushService(f.prisma as unknown as PrismaService, f.provider, null, settings);
    await expect(noKey.sendOneShot(adminId)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("requires an existing active adult QA account with recorded privacy consent", async () => {
    const f = fixture({ target: null });
    await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.send).not.toHaveBeenCalled();
    const underage = fixture({ target: { id: userId, dateOfBirth: new Date("2012-01-01T00:00:00.000Z") } });
    await expect(underage.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ForbiddenException);
    expect(underage.send).not.toHaveBeenCalled();
  });

  it("rejects missing or ambiguous device registrations without sending", async () => {
    for (const registrations of [[], [fixture().registration, fixture().registration]]) {
      const f = fixture({ registrations });
      await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ForbiddenException);
      expect(f.send).not.toHaveBeenCalled();
    }
  });

  it("rejects a returned registration bound to another account or installation", async () => {
    for (const patch of [{ userId: adminId }, { installationId: adminId }]) {
      const source = fixture();
      const bad = { ...source.registration, ...patch };
      const f = fixture({ registrations: [bad] });
      await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ForbiddenException);
      expect(f.send).not.toHaveBeenCalled();
    }
  });

  it("rejects stale and expired registration sessions", async () => {
    const source = fixture();
    for (const session of [
      { revokedAt: new Date(), expiresAt: null },
      { revokedAt: null, expiresAt: new Date("2000-01-01T00:00:00.000Z") },
    ]) {
      const f = fixture({ registrations: [{ ...source.registration, session }] });
      await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ForbiddenException);
      expect(f.send).not.toHaveBeenCalled();
    }
  });

  it("durably rejects replay before a second provider call", async () => {
    const f = fixture({ alreadyClaimed: true });
    await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ConflictException);
    expect(f.send).not.toHaveBeenCalled();
    expect(f.calls.some(({ method }) => method === "audit.create")).toBe(false);
  });

  it("consumes the one-shot attempt even when the provider fails and writes no secret to audit", async () => {
    const f = fixture({ sendFails: true });
    await expect(f.service.sendOneShot(adminId)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(f.send).toHaveBeenCalledTimes(1);
    const create = f.calls.find(({ method }) => method === "audit.create")?.args;
    expect(JSON.stringify(create)).not.toContain(token);
    expect(JSON.stringify(create)).not.toContain("tokenCiphertext");
    expect(f.calls.some(({ method }) => method === "audit.update")).toBe(true);
  });
});
