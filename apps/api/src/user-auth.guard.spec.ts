import { jest } from "@jest/globals";
import type { JwtService } from "@nestjs/jwt";
import type { PrismaService } from "./prisma.service.js";
import type { NotificationsService } from "./notifications.service.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { UserAuthGuard } = await import("./user-auth.guard.js");

describe("UserAuthGuard favourite presence transition", () => {
  const claims = { sub: "target-id", sid: "session-id", typ: "user" as const };
  const context = { switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: "Bearer token" } }) }) } as never;

  it("emits the notification contract only when the atomic heartbeat reports a real offline edge", async () => {
    const recordFavouriteAvailableInTransaction = jest.fn(async () => 1);
    const prisma = {
      refreshSession: { findUnique: async () => ({ id: claims.sid, userId: claims.sub, revokedAt: null, revokedReason: null, expiresAt: null }) },
      $transaction: async (operation: (tx: unknown) => unknown) => operation({ $queryRaw: async () => [{ wasOffline: true }] }),
    };
    const jwt = { verifyAsync: async () => claims };
    const guard = new UserAuthGuard(jwt as unknown as JwtService, prisma as unknown as PrismaService, { recordFavouriteAvailableInTransaction } as unknown as NotificationsService);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(recordFavouriteAvailableInTransaction).toHaveBeenCalledWith(expect.any(Object), claims.sub, expect.stringMatching(/^presence:\d+$/), expect.any(Date));
  });

  it("does not emit for a regular heartbeat or fail sign-in when the in-app notifier is unavailable", async () => {
    const recordFavouriteAvailableInTransaction = jest.fn(async () => { throw new Error("notification unavailable"); });
    const prisma = {
      refreshSession: { findUnique: async () => ({ id: claims.sid, userId: claims.sub, revokedAt: null, revokedReason: null, expiresAt: null }) },
      $transaction: async (operation: (tx: unknown) => unknown) => operation({ $queryRaw: async () => [{ wasOffline: true }] }),
    };
    const jwt = { verifyAsync: async () => claims };
    const guard = new UserAuthGuard(jwt as unknown as JwtService, prisma as unknown as PrismaService, { recordFavouriteAvailableInTransaction } as unknown as NotificationsService);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(recordFavouriteAvailableInTransaction).toHaveBeenCalledTimes(1);
  });
});
