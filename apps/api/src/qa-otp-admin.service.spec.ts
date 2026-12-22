import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { AdminRole } from "@prisma/client";
import { configuration } from "./config.js";
import { QaOtpAdminService } from "./qa-otp-admin.service.js";
import type { PrismaService } from "./prisma.service.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AuthService } = await import("./auth.service.js");

const targets = Array.from({ length: 10 }, (_, index) => `+167869716${80 + index}`);
const owner = { id: "synthetic-owner-admin", role: AdminRole.ADMIN };

function accountFile() {
  return JSON.stringify({ accounts: targets.map((phoneE164, index) => ({
    phoneE164,
    userId: `synthetic-qa-${index}`,
    code: randomBytes(32).toString("base64url"),
  })) });
}

function makeFixture() {
  const user = { id: "synthetic-qa-0", status: "ACTIVE", qaTestAccount: true, acceptedTermsAt: new Date("2025-01-01T00:00:00.000Z") };
  const tx = {
    $queryRaw: jest.fn(async (..._args: unknown[]) => []),
    user: { findUnique: jest.fn(async (_args: unknown): Promise<typeof user | null> => user) },
    otpChallenge: {
      findFirst: jest.fn(async (_args: unknown): Promise<{ id: string } | null> => null),
      create: jest.fn(async (_args: unknown): Promise<void> => undefined),
    },
    adminAuditLog: { create: jest.fn(async (_args: unknown): Promise<void> => undefined) },
  };
  const prisma = {
    user: { findUnique: jest.fn(async (_args: unknown): Promise<typeof user | null> => user) },
    $transaction: jest.fn(async (work: (value: typeof tx) => Promise<unknown>) => work(tx)),
  } as unknown as PrismaService;
  return { prisma, tx, user };
}

describe("QA OTP admin issuance", () => {
  let directory: string;
  let previous: { nodeEnv: string; ownerId: string | null; credentialsPath: string | null };

  beforeEach(async () => {
    previous = { nodeEnv: configuration.nodeEnv, ownerId: configuration.qaOtpOwnerAdminId, credentialsPath: configuration.qaOtpCredentialsFile };
    directory = await mkdtemp(join(tmpdir(), "uokay-qa-otp-admin-"));
    const file = join(directory, "credentials.json");
    await writeFile(file, accountFile(), { mode: 0o600 });
    configuration.nodeEnv = "development";
    configuration.qaOtpOwnerAdminId = owner.id;
    configuration.qaOtpCredentialsFile = file;
  });

  afterEach(async () => {
    configuration.nodeEnv = previous.nodeEnv;
    configuration.qaOtpOwnerAdminId = previous.ownerId;
    configuration.qaOtpCredentialsFile = previous.credentialsPath;
    await rm(directory, { recursive: true, force: true });
  });

  it("issues one random six-digit code, stores only its salted hash, and audits no code", async () => {
    const { prisma, tx } = makeFixture();
    const result = await new QaOtpAdminService(prisma).issue(owner, "1680");
    const createArg = tx.otpChallenge.create.mock.calls[0]?.[0] as { data: Record<string, unknown> };
    const auditArg = tx.adminAuditLog.create.mock.calls[0]?.[0] as { data: { action: string; targetType: string; metadata: Record<string, unknown> } };

    expect(result.code).toMatch(/^\d{6}$/);
    expect(result.suffix).toBe("1680");
    expect(Date.parse(result.expiresAt) - Date.now()).toBeGreaterThan(4 * 60 * 1000);
    expect(Date.parse(result.expiresAt) - Date.now()).toBeLessThanOrEqual(5 * 60 * 1000);
    expect(createArg.data).not.toHaveProperty("code");
    expect(createArg.data.codeHash).toMatch(/^[a-f\d]{64}$/);
    expect(createArg.data.codeHash).not.toBe(result.code);
    expect(createArg.data.salt).toMatch(/^[a-f\d]{32}$/);
    expect(auditArg.data.action).toBe("QA_OTP_CODE_ISSUED");
    expect(auditArg.data.targetType).toBe("QaOtpChallenge");
    expect(auditArg.data.metadata).toEqual({ accountSuffix: "1680", expiresAt: result.expiresAt });
    expect(JSON.stringify(auditArg)).not.toContain(result.code);
  });

  it("passes the issued challenge through the existing single-use OTP path and rejects replay and expiry", async () => {
    const { prisma, tx } = makeFixture();
    const issued = await new QaOtpAdminService(prisma).issue(owner, "1680");
    const issueArg = tx.otpChallenge.create.mock.calls[0]?.[0] as { data: { id: string; phoneE164: string; codeHash: string; salt: string; expiresAt: Date } };
    let consumed = false;
    const challenge = { ...issueArg.data, consumedAt: null, attempts: 0 };
    const user = {
      id: "synthetic-qa-0", phoneE164: targets[0], countryCode: "+1", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      status: "ACTIVE", qaTestAccount: true, nickname: "Synthetic QA", presencePreference: "ONLINE", lastSeenAt: new Date(),
    };
    const authTx = {
      otpChallenge: { updateMany: jest.fn(async () => {
        if (consumed || challenge.expiresAt <= new Date() || challenge.attempts >= 5) return { count: 0 };
        consumed = true;
        return { count: 1 };
      }) },
      user: { findUnique: jest.fn(async () => user), update: jest.fn(async () => user), updateMany: jest.fn(async () => ({ count: 1 })) },
      refreshSession: { findMany: jest.fn(async () => [{ id: "synthetic-active-session" }]) },
      sessionSwitchChallenge: { create: jest.fn(async () => ({ id: "synthetic-switch-challenge" })) },
    };
    const authPrisma = {
      otpChallenge: { findFirst: jest.fn(async () => !consumed && challenge.expiresAt > new Date() && challenge.attempts < 5 ? challenge : null) },
      user: { findUnique: jest.fn(async () => user) },
      $transaction: jest.fn(async (work: (value: typeof authTx) => Promise<unknown>) => work(authTx)),
    };
    const auth = new AuthService(authPrisma as never, { signAsync: jest.fn(async () => "synthetic-access") } as never);
    const input = { countryCode: "+1", phoneNumber: "6786971680", code: issued.code, ageConfirmed: true as const, termsAccepted: true as const, privacyAccepted: true as const };

    const first = await auth.verifyOtp(input, true);
    expect(first).toMatchObject({ switchRequired: true, deviceLabel: "another device", expiresIn: 180 });
    expect(consumed).toBe(true);
    await expect(auth.verifyOtp(input, true)).rejects.toMatchObject({ response: { code: "OTP_INVALID" } });
    expect(authTx.otpChallenge.updateMany).toHaveBeenCalledTimes(1);

    const expiredAuth = new AuthService({
      otpChallenge: { findFirst: jest.fn(async () => null) },
      user: { findUnique: jest.fn(async () => user) },
    } as never, { signAsync: jest.fn(async () => "synthetic-access") } as never);
    await expect(expiredAuth.verifyOtp(input, true)).rejects.toMatchObject({ response: { code: "OTP_INVALID" } });
  });

  it("returns only the fixed suffixes and a boolean account-readiness flag", async () => {
    const { prisma } = makeFixture();
    const rows = await new QaOtpAdminService(prisma).listTargets(owner);
    expect(rows.map((row) => row.suffix)).toEqual(Array.from({ length: 10 }, (_, i) => String(1680 + i)));
    expect(rows.every((row) => typeof row.available === "boolean")).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/\+\d{7,}/);
  });

  it("does not match an unapproved number just because its last four digits match", async () => {
    const nonApprovedPhone = "+14155551680";
    await writeFile(configuration.qaOtpCredentialsFile!, JSON.stringify({ accounts: [{
      phoneE164: nonApprovedPhone,
      userId: "synthetic-qa-non-approved",
      code: randomBytes(32).toString("base64url"),
    }] }));
    const { prisma, tx } = makeFixture();
    const rows = await new QaOtpAdminService(prisma).listTargets(owner);
    expect(rows.find((row) => row.suffix === "1680")?.available).toBe(false);
    await expect(new QaOtpAdminService(prisma).issue(owner, "1680")).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.otpChallenge.create).not.toHaveBeenCalled();
  });

  it("does not issue enrollment codes for an existing non-QA account", async () => {
    const phoneE164 = targets[3]!;
    await writeFile(configuration.qaOtpCredentialsFile!, JSON.stringify({ accounts: [{
      phoneE164, userId: null, enrollment: true, code: randomBytes(32).toString("base64url"),
    }] }));
    const existingNonQa = { id: "synthetic-existing-user", status: "ACTIVE", qaTestAccount: false, acceptedTermsAt: null };
    const userLookup = jest.fn(async () => existingNonQa);
    const tx = {
      $queryRaw: jest.fn(async (..._args: unknown[]) => []),
      user: { findUnique: userLookup },
      otpChallenge: { findFirst: jest.fn(async () => null), create: jest.fn(async (_args: unknown) => undefined) },
      adminAuditLog: { create: jest.fn(async (_args: unknown) => undefined) },
    };
    const prisma = {
      user: { findUnique: userLookup },
      $transaction: jest.fn(async (work: (value: typeof tx) => Promise<unknown>) => work(tx)),
    } as unknown as PrismaService;
    await expect(new QaOtpAdminService(prisma).issue(owner, "1683")).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.otpChallenge.create).not.toHaveBeenCalled();
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("denies ordinary administrators before reading accounts or creating a challenge", async () => {
    const { prisma, tx } = makeFixture();
    await expect(new QaOtpAdminService(prisma).issue({ id: "different-admin", role: AdminRole.ADMIN }, "1680"))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(tx.otpChallenge.create).not.toHaveBeenCalled();
  });

  it("denies non-admin roles and all production calls", async () => {
    const { prisma, tx } = makeFixture();
    await expect(new QaOtpAdminService(prisma).issue({ id: owner.id, role: AdminRole.MODERATOR }, "1680"))
      .rejects.toBeInstanceOf(ForbiddenException);
    configuration.nodeEnv = "production";
    await expect(new QaOtpAdminService(prisma).issue(owner, "1680")).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.otpChallenge.create).not.toHaveBeenCalled();
  });

  it("rejects arbitrary suffixes and accounts that are missing or not active QA users", async () => {
    const { prisma, tx } = makeFixture();
    await expect(new QaOtpAdminService(prisma).issue(owner, "1683")).rejects.toBeInstanceOf(NotFoundException);
    const missingUserLookup = jest.fn(async (_args: unknown): Promise<null> => null);
    const missingUserPrisma = { user: { findUnique: missingUserLookup } } as unknown as PrismaService;
    await expect(new QaOtpAdminService(missingUserPrisma).issue(owner, "1680")).rejects.toBeInstanceOf(NotFoundException);
    expect(missingUserLookup).toHaveBeenCalledTimes(1);
    expect(tx.otpChallenge.create).not.toHaveBeenCalled();
  });

  it("refuses a second active challenge and does not create a second audit event", async () => {
    const { prisma, tx } = makeFixture();
    tx.otpChallenge.findFirst.mockResolvedValue({ id: "synthetic-active-challenge" });
    await expect(new QaOtpAdminService(prisma).issue(owner, "1680")).rejects.toBeInstanceOf(ConflictException);
    expect(tx.otpChallenge.create).not.toHaveBeenCalled();
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("issues pending enrollment only to exact approved targets and verification still requires consent", async () => {
    const enrollmentAccounts = targets.map((phoneE164) => ({
      phoneE164, userId: null, enrollment: true, code: randomBytes(32).toString("base64url"),
    }));
    await writeFile(configuration.qaOtpCredentialsFile!, JSON.stringify({ accounts: enrollmentAccounts }));
    const pendingUserLookup = jest.fn(async () => null);
    const pendingTx = {
      $queryRaw: jest.fn(async (..._args: unknown[]) => []),
      user: { findUnique: pendingUserLookup },
      otpChallenge: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async (_args: unknown): Promise<void> => undefined),
      },
      adminAuditLog: { create: jest.fn(async (_args: unknown): Promise<void> => undefined) },
    };
    const pendingPrisma = {
      user: { findUnique: pendingUserLookup },
      $transaction: jest.fn(async (work: (value: typeof pendingTx) => Promise<unknown>) => work(pendingTx)),
    } as unknown as PrismaService;
    const service = new QaOtpAdminService(pendingPrisma);
    const listed = await service.listTargets(owner);
    expect(listed).toEqual(Array.from({ length: 10 }, (_, index) => ({ suffix: String(1680 + index), available: true })));

    const issuedCodes = [];
    for (let index = 0; index < 10; index += 1) issuedCodes.push(await service.issue(owner, String(1680 + index)));
    expect(pendingTx.otpChallenge.create).toHaveBeenCalledTimes(10);
    const createdPhones = (pendingTx.otpChallenge.create as jest.Mock).mock.calls.map((call) => (call[0] as { data: { phoneE164: string } }).data.phoneE164);
    expect(createdPhones).toEqual(targets);

    const issued = issuedCodes[2]!;
    expect(issued.suffix).toBe("1682");
    expect(issued.code).toMatch(/^\d{6}$/);
    const challenge = (pendingTx.otpChallenge.create as jest.Mock).mock.calls[2]?.[0] as { data: {
      id: string; phoneE164: string; codeHash: string; salt: string; expiresAt: Date;
    } };
    expect(challenge.data.phoneE164).toBe(targets[2]);
    expect(pendingUserLookup).toHaveBeenCalled();
    expect(JSON.stringify(pendingTx.adminAuditLog.create.mock.calls)).not.toContain(issued.code);

    const authTransaction = jest.fn(async (_work: unknown) => { throw new Error("Consent failure must happen before account transaction."); });
    const auth = new AuthService({
      otpChallenge: { findFirst: jest.fn(async () => ({ ...challenge.data, consumedAt: null, attempts: 0 })) },
      user: { findUnique: jest.fn(async () => null) },
      $transaction: authTransaction,
    } as never, { signAsync: jest.fn(async () => "synthetic-access") } as never);
    await expect(auth.verifyOtp({
      countryCode: "+1", phoneNumber: "6786971682", code: issued.code,
      ageConfirmed: true, termsAccepted: false, privacyAccepted: true,
    } as never, true)).rejects.toMatchObject({ response: { code: "LEGAL_CONSENT_REQUIRED" } });
    expect(authTransaction).not.toHaveBeenCalled();
  });
});
