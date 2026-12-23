import { describe, expect, it, jest } from "@jest/globals";
import { UnauthorizedException } from "@nestjs/common";
import { AdminRole } from "@prisma/client";
import { hashOpaqueToken } from "./security.js";
import type { PrismaService } from "./prisma.service.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AdminAuthGuard } = await import("./admin-auth.guard.js");

function context() {
  const request: { headers: Record<string, string>; admin?: unknown } = { headers: { authorization: "Bearer synthetic-admin-jwt" } };
  return { request, context: { switchToHttp: () => ({ getRequest: () => request }) } };
}

describe("administrator password-version token binding", () => {
  it("accepts a valid token version matching the current admin password hash", async () => {
    const passwordHash = "ab".repeat(64);
    const claims = { sub: "synthetic-admin-1", typ: "admin" as const, role: AdminRole.ADMIN, cv: hashOpaqueToken(`admin-credential:${passwordHash}`) };
    const jwt = { verifyAsync: jest.fn(async () => claims) };
    const prisma = { adminAccount: { findFirst: jest.fn(async () => ({ role: AdminRole.ADMIN, passwordHash })) } };
    const { request, context: httpContext } = context();
    await expect(new AdminAuthGuard(jwt as never, prisma as unknown as PrismaService).canActivate(httpContext as never)).resolves.toBe(true);
    expect(request.admin).toEqual(claims);
  });

  it("rejects legacy, altered, or stale admin tokens after a password change", async () => {
    const passwordHash = "cd".repeat(64);
    const jwt = { verifyAsync: jest.fn(async () => ({
      sub: "synthetic-admin-1", typ: "admin", role: AdminRole.ADMIN,
      cv: hashOpaqueToken(`admin-credential:${"ef".repeat(64)}`),
    })) };
    const prisma = { adminAccount: { findFirst: jest.fn(async () => ({ role: AdminRole.ADMIN, passwordHash })) } };
    const { context: httpContext } = context();
    await expect(new AdminAuthGuard(jwt as never, prisma as unknown as PrismaService).canActivate(httpContext as never))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });
});
