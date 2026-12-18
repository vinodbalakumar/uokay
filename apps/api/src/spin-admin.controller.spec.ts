import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { describe, expect, it, jest } from "@jest/globals";
import { configuration } from "./config.js";
import type { AdminClaims } from "./admin-auth.guard.js";
import type { PrismaService } from "./prisma.service.js";

jest.unstable_mockModule("./admin-auth.guard.js", () => ({
  AdminAuthGuard: class MockAdminAuthGuard {},
}));
const { SpinAdminController } = await import("./spin-admin.controller.js");

const admin = { sub: "admin-id", typ: "admin", role: "ADMIN" } as AdminClaims;
const moderator = { sub: "moderator-id", typ: "admin", role: "MODERATOR" } as AdminClaims;

describe("SpinAdminController", () => {
  it("restricts reward config changes to administrators", async () => {
    const prisma = { $transaction: jest.fn() };
    const controller = new SpinAdminController(prisma as unknown as PrismaService);

    await expect(controller.updateConfig(moderator, {
      enabled: true,
      cooldownHours: 24,
      rewards: [{ credits: 5, weightBasisPoints: 10_000 }],
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("requires enabled reward probabilities to sum to exactly 10,000 basis points", async () => {
    const prisma = { $transaction: jest.fn() };
    const controller = new SpinAdminController(prisma as unknown as PrismaService);

    await expect(controller.updateConfig(admin, {
      enabled: true,
      cooldownHours: 24,
      rewards: [{ credits: 5, weightBasisPoints: 9_999 }],
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects duplicate reward sort orders before the config transaction starts", async () => {
    const prisma = { $transaction: jest.fn() };
    const controller = new SpinAdminController(prisma as unknown as PrismaService);

    await expect(controller.updateConfig(admin, {
      enabled: true,
      cooldownHours: 24,
      rewards: [
        { credits: 0, weightBasisPoints: 4_000, sortOrder: 0 },
        { credits: 5, weightBasisPoints: 6_000, sortOrder: 0 },
      ],
    })).rejects.toMatchObject({ response: { code: "SPIN_REWARD_ORDER_INVALID" } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("prevents reward config mutation in production", async () => {
    const originalEnvironment = configuration.nodeEnv;
    configuration.nodeEnv = "production";
    const prisma = { $transaction: jest.fn() };
    const controller = new SpinAdminController(prisma as unknown as PrismaService);
    try {
      await expect(controller.updateConfig(admin, {
        enabled: true,
        cooldownHours: 24,
        rewards: [{ credits: 5, weightBasisPoints: 10_000 }],
      })).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    } finally {
      configuration.nodeEnv = originalEnvironment;
    }
  });

  it("audits a full config replacement in the same transaction", async () => {
    const previous = {
      id: "default",
      enabled: true,
      cooldownHours: 24,
      configVersion: 1,
      updatedAt: new Date("2026-12-15T10:00:00.000Z"),
      rewards: [{ id: "old-reward", configId: "default", credits: 5, weightBasisPoints: 10_000, displayName: "5 UCoins", color: "#EC008C", sortOrder: 0 }],
    };
    const current = {
      ...previous,
      enabled: false,
      cooldownHours: 48,
      configVersion: 2,
      updatedAt: new Date("2026-12-15T11:00:00.000Z"),
      rewards: [{ id: "old-reward", configId: "default", credits: 25, weightBasisPoints: 10_000, displayName: "25 UCoins", color: "#F59E0B", sortOrder: 0 }],
    };
    const auditCreate = jest.fn(async (args: unknown) => { void args; return {}; });
    const configUpdateCalls: unknown[] = [];
    const tx = {
      spinRewardConfig: {
        findUnique: async () => previous,
        update: jest.fn(async (args: unknown) => { configUpdateCalls.push(args); return current; }),
        findUniqueOrThrow: async () => current,
      },
      spinRewardOption: {
        deleteMany: async () => ({ count: 1 }),
        upsert: jest.fn(async ({ create }: { create: unknown }) => create),
      },
      adminAuditLog: { create: auditCreate },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    const controller = new SpinAdminController(prisma as unknown as PrismaService);

    await expect(controller.updateConfig(admin, {
      enabled: false,
      cooldownHours: 48,
      rewards: [{ id: "old-reward", credits: 25, weightBasisPoints: 10_000, displayName: "25 UCoins", color: "#F59E0B", sortOrder: 0 }],
    })).resolves.toMatchObject({ data: { enabled: false, cooldownHours: 48, rewards: [{ credits: 25, weightBasisPoints: 10_000 }] } });
    expect(configUpdateCalls[0]).toMatchObject({ data: { enabled: false, cooldownHours: 48, configVersion: 2 } });
    expect(tx.spinRewardOption.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "old-reward" },
      create: expect.objectContaining({ id: "old-reward", credits: 25, displayName: "25 UCoins", color: "#F59E0B", sortOrder: 0 }),
    }));
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        adminId: admin.sub,
        action: "SPIN_REWARD_CONFIG_UPDATED",
        targetType: "SpinRewardConfig",
        targetId: "default",
        metadata: expect.objectContaining({
          previous: expect.objectContaining({ enabled: true, cooldownHours: 24 }),
          current: expect.objectContaining({ enabled: false, cooldownHours: 48, configurationVersion: 2 }),
        }),
      }),
    }));
  });

  it("restricts claim activity to finance administrators", async () => {
    const prisma = { spinClaim: { findMany: jest.fn(), count: jest.fn() }, $transaction: jest.fn() };
    const controller = new SpinAdminController(prisma as unknown as PrismaService);

    await expect(controller.claims(moderator, {})).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
