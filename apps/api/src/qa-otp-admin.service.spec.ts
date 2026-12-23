import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { AdminRole } from "@prisma/client";
import { configuration } from "./config.js";
import { encryptQaOtp } from "./qa-otp-readback.js";
import { QaOtpAdminService } from "./qa-otp-admin.service.js";
import type { PrismaService } from "./prisma.service.js";

const phone = "+16786971680";
const owner = { id: "synthetic-owner-admin", role: AdminRole.ADMIN };
const user = { id: "synthetic-qa-0", status: "ACTIVE", qaTestAccount: true, acceptedTermsAt: new Date("2025-01-01T00:00:00.000Z") };

function accountFile() {
  return JSON.stringify({ accounts: [{ phoneE164: phone, userId: user.id, code: randomBytes(32).toString("base64url") }] });
}

function makeFixture(challenge: Record<string, unknown> | null = null) {
  const userLookup = jest.fn(async () => user);
  const auditCreate = jest.fn(async (_args: unknown) => undefined);
  const challengeFindFirst = jest.fn(async () => challenge ? {
    expiresAt: challenge.expiresAt as Date, consumedAt: challenge.consumedAt as Date | null, attempts: challenge.attempts as number,
    qaCodeCiphertext: challenge.qaCodeCiphertext as string | null, qaCodeNonce: challenge.qaCodeNonce as string | null, qaCodeTag: challenge.qaCodeTag as string | null,
  } : null);
  const challengeFindUnique = jest.fn(async (_args: unknown) => challenge);
  const tx = {
    $queryRaw: jest.fn(async (..._args: unknown[]) => challenge && challenge.consumedAt === null && (challenge.expiresAt as Date) > new Date() && (challenge.attempts as number) < 5 ? [{ id: challenge.id as string }] : []),
    otpChallenge: { findFirst: challengeFindFirst, findUnique: challengeFindUnique },
    adminAuditLog: { create: auditCreate },
  };
  const prisma = {
    user: { findUnique: userLookup },
    otpChallenge: { findFirst: challengeFindFirst },
    $transaction: jest.fn(async (work: (value: typeof tx) => Promise<unknown>) => work(tx)),
  } as unknown as PrismaService;
  return { prisma, tx, userLookup, challengeFindFirst, challengeFindUnique, auditCreate };
}

describe("app-requested QA OTP owner readback", () => {
  let directory: string;
  let previous: { nodeEnv: string; ownerId: string | null; credentialsPath: string | null; readbackKey: string | null };
  let key: string;

  beforeEach(async () => {
    previous = { nodeEnv: configuration.nodeEnv, ownerId: configuration.qaOtpOwnerAdminId, credentialsPath: configuration.qaOtpCredentialsFile, readbackKey: configuration.qaOtpReadbackKey };
    directory = await mkdtemp(join(tmpdir(), "uokay-qa-otp-readback-"));
    const file = join(directory, "credentials.json");
    await writeFile(file, accountFile(), { mode: 0o600 });
    key = randomBytes(32).toString("base64url");
    configuration.nodeEnv = "development";
    configuration.qaOtpOwnerAdminId = owner.id;
    configuration.qaOtpCredentialsFile = file;
    configuration.qaOtpReadbackKey = key;
  });

  afterEach(async () => {
    configuration.nodeEnv = previous.nodeEnv;
    configuration.qaOtpOwnerAdminId = previous.ownerId;
    configuration.qaOtpCredentialsFile = previous.credentialsPath;
    configuration.qaOtpReadbackKey = previous.readbackKey;
    await rm(directory, { recursive: true, force: true });
  });

  it("shows no challenge until the app requests one", async () => {
    const { prisma } = makeFixture();
    const service = new QaOtpAdminService(prisma);
    await expect(service.listTargets(owner)).resolves.toContainEqual({ suffix: "1680", available: true, challengeStatus: "NONE", expiresAt: null });
    await expect(service.readActiveChallenge(owner, "1680")).rejects.toBeInstanceOf(ConflictException);
  });

  it("reads the matching app-created code and audits metadata without recording the code", async () => {
    const code = "042731";
    const id = "synthetic-app-created-challenge";
    const expiresAt = new Date(Date.now() + 240_000);
    const encrypted = encryptQaOtp(code, key, id, phone);
    const challenge = { id, phoneE164: phone, codeHash: "a".repeat(64), salt: "b".repeat(32), expiresAt, consumedAt: null, attempts: 0, ...{
      qaCodeCiphertext: encrypted.ciphertext, qaCodeNonce: encrypted.nonce, qaCodeTag: encrypted.tag,
    } };
    const { prisma, auditCreate, challengeFindUnique } = makeFixture(challenge);
    const service = new QaOtpAdminService(prisma);
    await expect(service.listTargets(owner)).resolves.toContainEqual({ suffix: "1680", available: true, challengeStatus: "ACTIVE", expiresAt: expiresAt.toISOString() });
    const result = await service.readActiveChallenge(owner, "1680");
    expect(result).toEqual({ suffix: "1680", code, expiresAt: expiresAt.toISOString() });
    expect(challengeFindUnique).toHaveBeenCalledWith({ where: { id } });
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      action: "QA_OTP_CODE_READBACK", targetId: id, metadata: { accountSuffix: "1680", expiresAt: expiresAt.toISOString() },
    }) }));
    expect(JSON.stringify(auditCreate.mock.calls)).not.toContain(code);
  });

  it("blocks non-owner, production, unapproved targets and unavailable account rows", async () => {
    const { prisma, userLookup, challengeFindUnique } = makeFixture();
    const service = new QaOtpAdminService(prisma);
    await expect(service.readActiveChallenge({ id: "other-admin", role: AdminRole.ADMIN }, "1680")).rejects.toBeInstanceOf(ForbiddenException);
    expect(userLookup).not.toHaveBeenCalled();
    configuration.nodeEnv = "production";
    await expect(service.readActiveChallenge(owner, "1680")).rejects.toBeInstanceOf(ForbiddenException);
    configuration.nodeEnv = "development";
    await expect(service.readActiveChallenge(owner, "1683")).rejects.toBeInstanceOf(NotFoundException);
    expect(challengeFindUnique).not.toHaveBeenCalled();
  });

  it("does not reveal an expired, used, locked, legacy or tampered challenge", async () => {
    const expired = makeFixture({ id: "expired", expiresAt: new Date(Date.now() - 1000), consumedAt: null, attempts: 0 });
    await expect(new QaOtpAdminService(expired.prisma).readActiveChallenge(owner, "1680")).rejects.toBeInstanceOf(ConflictException);
    const used = makeFixture({ id: "used", expiresAt: new Date(Date.now() + 100_000), consumedAt: new Date(), attempts: 0 });
    await expect(new QaOtpAdminService(used.prisma).readActiveChallenge(owner, "1680")).rejects.toBeInstanceOf(ConflictException);
    const locked = makeFixture({ id: "locked", expiresAt: new Date(Date.now() + 100_000), consumedAt: null, attempts: 5 });
    await expect(new QaOtpAdminService(locked.prisma).readActiveChallenge(owner, "1680")).rejects.toBeInstanceOf(ConflictException);
    const legacy = makeFixture({ id: "legacy", expiresAt: new Date(Date.now() + 100_000), consumedAt: null, attempts: 0 });
    await expect(new QaOtpAdminService(legacy.prisma).listTargets(owner)).resolves.toContainEqual(expect.objectContaining({ suffix: "1680", challengeStatus: "UNAVAILABLE" }));
    await expect(new QaOtpAdminService(legacy.prisma).readActiveChallenge(owner, "1680")).rejects.toMatchObject({ response: { code: "QA_OTP_READBACK_UNAVAILABLE" } });
  });
});
