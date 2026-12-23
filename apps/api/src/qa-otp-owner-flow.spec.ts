import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { AdminRole } from "@prisma/client";
import { Test } from "@nestjs/testing";
import { configuration } from "./config.js";
import type { PrismaService } from "./prisma.service.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const [{ JwtService }, { AuthService }, { QaOtpAdminService }, { AuthController }, { QaOtpAdminController }, { AdminAuthGuard }, { UserAuthGuard }, { IpGeolocationService }, { NotificationsService }] = await Promise.all([
  import("@nestjs/jwt"),
  import("./auth.service.js"), import("./qa-otp-admin.service.js"), import("./auth.controller.js"),
  import("./qa-otp-admin.controller.js"), import("./admin-auth.guard.js"), import("./user-auth.guard.js"), import("./ip-geolocation.service.js"), import("./notifications.service.js"),
]);

describe("QA app request to owner readback and one-use verification", () => {
  let directory: string;
  let oldConfig: { nodeEnv: string; owner: string | null; credentials: string | null; key: string | null };

  beforeEach(async () => {
    oldConfig = { nodeEnv: configuration.nodeEnv, owner: configuration.qaOtpOwnerAdminId, credentials: configuration.qaOtpCredentialsFile, key: configuration.qaOtpReadbackKey };
    directory = await mkdtemp(join(tmpdir(), "uokay-qa-otp-flow-"));
    await writeFile(join(directory, "accounts.json"), JSON.stringify({ accounts: [{ phoneE164: "+16786971680", userId: "synthetic-flow-qa-user" }] }), { mode: 0o600 });
    configuration.nodeEnv = "development";
    configuration.qaOtpOwnerAdminId = "synthetic-flow-owner";
    configuration.qaOtpCredentialsFile = join(directory, "accounts.json");
    configuration.qaOtpReadbackKey = randomBytes(32).toString("base64url");
  });

  afterEach(async () => {
    configuration.nodeEnv = oldConfig.nodeEnv;
    configuration.qaOtpOwnerAdminId = oldConfig.owner;
    configuration.qaOtpCredentialsFile = oldConfig.credentials;
    configuration.qaOtpReadbackKey = oldConfig.key;
    await rm(directory, { recursive: true, force: true });
  });

  it("creates from the app request, lets only the owner read the same code, and consumes it once", async () => {
    const user = {
      id: "synthetic-flow-qa-user", phoneE164: "+16786971680", countryCode: "+1", status: "ACTIVE", qaTestAccount: true,
      acceptedTermsAt: new Date("2025-01-01T00:00:00.000Z"), acceptedTermsVersion: "test", acceptedPrivacyAt: new Date("2025-01-01T00:00:00.000Z"),
      acceptedPrivacyVersion: "test", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), nickname: "QA", presencePreference: "ONLINE",
      lastSeenAt: new Date(), defaultAvatar: null, initiatedCalls: [], receivedCalls: [], callAvailability: { audio: false, video: false },
    };
    let challenge: Record<string, unknown> | null = null;
    let consumed = false;
    const noUserSecrets = jest.fn();
    const otp = {
      findFirst: async () => challenge && !consumed && (challenge.expiresAt as Date) > new Date() && (challenge.attempts as number) < 5 ? challenge : null,
      findUnique: async () => challenge,
      create: async ({ data }: { data: Record<string, unknown> }) => { challenge = { ...data, attempts: 0, consumedAt: null, createdAt: new Date() }; return challenge; },
      update: async ({ data }: { data: { attempts: { increment: number } } }) => { if (challenge) challenge.attempts = (challenge.attempts as number) + data.attempts.increment; return challenge; },
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        if ("consumedAt" in data && challenge && !consumed) { consumed = true; Object.assign(challenge, data); return { count: 1 }; }
        return { count: 0 };
      },
    };
    const tx = {
      $queryRaw: async () => challenge && !consumed ? [{ id: challenge.id }] : [],
      otpChallenge: otp,
      user: {
        findUnique: async () => user,
        update: async () => user,
        updateMany: async () => ({ count: 1 }),
      },
      refreshSession: { findMany: async () => [{ id: "synthetic-existing-session" }] },
      sessionSwitchChallenge: { create: async () => ({ id: "synthetic-switch" }) },
      adminAuditLog: { create: async ({ data }: { data: Record<string, unknown> }) => { noUserSecrets(JSON.stringify(data)); } },
    };
    const prisma = {
      user: { findUnique: async () => user },
      otpChallenge: otp,
      $transaction: async (work: (value: typeof tx) => Promise<unknown>) => work(tx),
    } as unknown as PrismaService;
    const auth = new AuthService(prisma, { signAsync: async () => "synthetic-access" } as never);
    const admin = new QaOtpAdminService(prisma);
    const owner = { id: "synthetic-flow-owner", role: AdminRole.ADMIN };

    const moduleBuilder = Test.createTestingModule({
      controllers: [AuthController, QaOtpAdminController],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: QaOtpAdminService, useValue: admin },
        { provide: IpGeolocationService, useValue: { detectForLoginProfile: noUserSecrets } },
        { provide: JwtService, useValue: {} },
        { provide: NotificationsService, useValue: {} },
        { provide: (await import("./prisma.service.js")).PrismaService, useValue: prisma },
      ],
    });
    moduleBuilder.overrideGuard(AdminAuthGuard).useValue({ canActivate: (context: { switchToHttp: () => { getRequest: () => { admin?: unknown } } }) => { context.switchToHttp().getRequest().admin = { sub: owner.id, typ: "admin", role: owner.role }; return true; } });
    moduleBuilder.overrideGuard(UserAuthGuard).useValue({ canActivate: () => true });
    const testingModule = await moduleBuilder.compile();
    const app = testingModule.createNestApplication();
    try {
      await app.listen(0, "127.0.0.1");
      const baseUrl = await app.getUrl();
      const noRequest = await fetch(`${baseUrl}/admin/qa-otp/targets`);
      expect(noRequest.status).toBe(200);
      expect((await noRequest.json() as { data: { items: Array<{ suffix: string; challengeStatus: string }> } }).data.items.find((item) => item.suffix === "1680")?.challengeStatus).toBe("NONE");
      const earlyRead = await fetch(`${baseUrl}/admin/qa-otp/1680/read`, { method: "POST" });
      expect(earlyRead.status).toBe(409);

      const requested = await fetch(`${baseUrl}/auth/otp/request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ countryCode: "+1", phoneNumber: "6786971680" }) });
      expect(requested.status).toBe(200);
      const requestBody = await requested.json() as { data: Record<string, unknown> };
      expect(requestBody.data).toEqual({ delivery: "QA_SIMULATION", expiresIn: 300 });
      expect(JSON.stringify(requestBody)).not.toMatch(/\b\d{6}\b/);
      expect(challenge).toBeTruthy();

      const read = await fetch(`${baseUrl}/admin/qa-otp/1680/read`, { method: "POST" });
      expect(read.status).toBe(201);
      expect(read.headers.get("cache-control")).toContain("no-store");
      const readBody = await read.json() as { data: { code: string; expiresAt: string } };
      const retrieved = readBody.data.code;
      expect(retrieved).toMatch(/^\d{6}$/);
      expect(noUserSecrets.mock.calls.join(" ")).not.toContain(retrieved);

      const verify = async (code: string) => fetch(`${baseUrl}/auth/otp/verify`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-uokay-session-switch": "v1" },
        body: JSON.stringify({ countryCode: "+1", phoneNumber: "6786971680", code, ageConfirmed: true, termsAccepted: true, privacyAccepted: true }),
      });
      const wrongCode = retrieved === "000000" ? "000001" : "000000";
      expect((await verify(wrongCode)).status).toBe(401);
      const verified = await verify(retrieved);
      expect(verified.status).toBe(200);
      expect((await verified.json() as { data: { switchRequired: boolean } }).data.switchRequired).toBe(true);
      expect(consumed).toBe(true);
      expect((await verify(retrieved)).status).toBe(401);
      expect((await fetch(`${baseUrl}/admin/qa-otp/1680/read`, { method: "POST" })).status).toBe(409);
    } finally {
      await app.close();
      await testingModule.close();
    }
  });
});
