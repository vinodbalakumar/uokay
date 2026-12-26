import { jest } from "@jest/globals";
import { randomBytes } from "node:crypto";
import { hashOtp } from "./security.js";
import { decryptQaOtp } from "./qa-otp-readback.js";
import { configuration } from "./config.js";
import { removeSyntheticQaCredentials, syntheticQaCode, syntheticQaEnrollmentCode, syntheticQaEnrollmentPhone, syntheticQaUserId } from "./test-qa-otp.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AuthService } = await import("./auth.service.js");
const readbackKey = randomBytes(32).toString("base64url");
configuration.qaOtpReadbackKey = readbackKey;

function requestPrisma(userLookup: (...args: never[]) => Promise<unknown>, findActive: (...args: never[]) => Promise<unknown>, create: (...args: never[]) => Promise<unknown>) {
  const tx = {
    $queryRaw: jest.fn(async (..._args: unknown[]) => []),
    otpChallenge: { findFirst: findActive, create, updateMany: jest.fn(async () => ({ count: 0 })) },
  };
  return {
    user: { findUnique: userLookup },
    $transaction: jest.fn(async (work: (transaction: typeof tx) => Promise<unknown>) => work(tx)),
  };
}

afterAll(() => removeSyntheticQaCredentials());

describe("AuthService", () => {
  it("rejects a Canadian +1 number before QA lookup or challenge creation", async () => {
    const lookup = jest.fn(async () => ({ id: "should-not-be-read", status: "ACTIVE", qaTestAccount: true }));
    const create = jest.fn(async () => ({ id: "should-not-be-created" }));
    const service = new AuthService(requestPrisma(lookup, jest.fn(async () => null), create) as never, { signAsync: jest.fn(async () => "access-token") } as never);

    await expect(service.requestOtp({ countryCode: "+1", phoneNumber: "4165550123" }, "127.0.0.1"))
      .rejects.toMatchObject({ response: { code: "PHONE_INVALID" } });
    expect(lookup).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("returns no code and creates a challenge only for the explicitly bound synthetic QA account", async () => {
    const create = jest.fn(async (_input: unknown) => ({ id: "synthetic-challenge" }));
    const prisma = requestPrisma(jest.fn(async () => ({ id: syntheticQaUserId, status: "ACTIVE", qaTestAccount: true })), jest.fn(async () => null), create);
    const service = new AuthService(prisma as never, { signAsync: jest.fn(async () => "access-token") } as never);

    const result = await service.requestOtp({ countryCode: "+1", phoneNumber: "2025550123" }, "127.0.0.1");
    expect(result).toEqual({ delivery: "QA_SIMULATION", expiresIn: 300 });
    expect(create).toHaveBeenCalledTimes(1);
    const createData = create.mock.calls[0]?.[0] as { data: { id: string; phoneE164: string; codeHash: string; salt: string; qaCodeCiphertext: string; qaCodeNonce: string; qaCodeTag: string } } | undefined;
    expect(createData?.data.phoneE164).toBe("+12025550123");
    expect(createData?.data.codeHash).toMatch(/^[a-f\d]{64}$/);
    expect(createData?.data.qaCodeCiphertext).toBeTruthy();
    expect(decryptQaOtp({ ciphertext: createData!.data.qaCodeCiphertext, nonce: createData!.data.qaCodeNonce, tag: createData!.data.qaCodeTag }, readbackKey, createData!.data.id, "+12025550123")).toMatch(/^\d{6}$/);
    expect(JSON.stringify(create.mock.calls)).not.toContain(syntheticQaCode);
  });

  it("fails closed when QA credentials are not configured and does not create a challenge", async () => {
    const prior = process.env.QA_OTP_CREDENTIALS_FILE;
    delete process.env.QA_OTP_CREDENTIALS_FILE;
    try {
      const create = jest.fn(async () => ({ id: "unexpected" }));
      const service = new AuthService(requestPrisma(jest.fn(async () => ({ id: syntheticQaUserId, status: "ACTIVE", qaTestAccount: true })), jest.fn(async () => null), create) as never, { signAsync: jest.fn(async () => "access-token") } as never);
      await expect(service.requestOtp({ countryCode: "+1", phoneNumber: "2025550123" }, "127.0.0.1"))
        .rejects.toMatchObject({ response: { code: "OTP_DELIVERY_UNAVAILABLE" } });
      expect(create).not.toHaveBeenCalled();
    } finally {
      if (prior) process.env.QA_OTP_CREDENTIALS_FILE = prior;
    }
  });

  it("fails closed without the independent protected readback key", async () => {
    const previous = configuration.qaOtpReadbackKey;
    configuration.qaOtpReadbackKey = null;
    try {
      const create = jest.fn(async () => ({ id: "unexpected" }));
      const service = new AuthService(requestPrisma(jest.fn(async () => ({ id: syntheticQaUserId, status: "ACTIVE", qaTestAccount: true })), jest.fn(async () => null), create) as never, { signAsync: jest.fn(async () => "access-token") } as never);
      await expect(service.requestOtp({ countryCode: "+1", phoneNumber: "2025550123" }, "127.0.0.1"))
        .rejects.toMatchObject({ response: { code: "OTP_DELIVERY_UNAVAILABLE" } });
      expect(create).not.toHaveBeenCalled();
    } finally {
      configuration.qaOtpReadbackKey = previous;
    }
  });

  it("does not issue a QA challenge for an ordinary account even when the file maps its phone and ID", async () => {
    const create = jest.fn(async (_input: unknown) => ({ id: "unexpected" }));
    const service = new AuthService(requestPrisma(jest.fn(async () => ({ id: syntheticQaUserId, status: "ACTIVE", qaTestAccount: false })), jest.fn(async () => null), create) as never, { signAsync: jest.fn(async () => "access-token") } as never);

    await expect(service.requestOtp({ countryCode: "+1", phoneNumber: "2025550123" }, "127.0.0.1"))
      .rejects.toMatchObject({ response: { code: "OTP_DELIVERY_UNAVAILABLE" } });
    expect(create).not.toHaveBeenCalled();
  });

  it("issues a challenge for the exact protected enrollment credential only when no account exists", async () => {
    const create = jest.fn(async (_input: unknown) => ({ id: "enrollment-challenge" }));
    const service = new AuthService(requestPrisma(jest.fn(async () => null), jest.fn(async () => null), create) as never, { signAsync: jest.fn(async () => "access-token") } as never);
    const result = await service.requestOtp({ countryCode: "+1", phoneNumber: syntheticQaEnrollmentPhone.slice(2) }, "127.0.0.1");
    expect(result).toEqual({ delivery: "QA_SIMULATION", expiresIn: 300 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(create.mock.calls[0]?.[0])).not.toContain(syntheticQaEnrollmentCode);
  });

  it("does not let a pending-enrollment credential issue a challenge for an ordinary existing account", async () => {
    const create = jest.fn(async (_input: unknown) => ({ id: "unexpected" }));
    const service = new AuthService(requestPrisma(jest.fn(async () => ({ id: "ordinary-user", status: "ACTIVE", qaTestAccount: false })), jest.fn(async () => null), create) as never, { signAsync: jest.fn(async () => "access-token") } as never);
    await expect(service.requestOtp({ countryCode: "+1", phoneNumber: syntheticQaEnrollmentPhone.slice(2) }, "127.0.0.1"))
      .rejects.toMatchObject({ response: { code: "OTP_DELIVERY_UNAVAILABLE" } });
    expect(create).not.toHaveBeenCalled();
  });

  it("does not replace or disclose a challenge already created by an app request", async () => {
    const create = jest.fn(async (_input: unknown) => ({ id: "unexpected" }));
    const expiry = new Date(Date.now() + 90_000);
    const findFirst = jest.fn(async () => ({ id: "app-challenge", expiresAt: expiry }));
    const service = new AuthService(requestPrisma(jest.fn(async () => ({ id: syntheticQaUserId, status: "ACTIVE", qaTestAccount: true })), findFirst, create) as never, { signAsync: jest.fn(async () => "access-token") } as never);
    const result = await service.requestOtp({ countryCode: "+1", phoneNumber: "2025550123" }, "127.0.0.1");
    expect(result.delivery).toBe("QA_SIMULATION");
    expect(result.expiresIn).toBeGreaterThan(0);
    expect(result.expiresIn).toBeLessThanOrEqual(90);
    expect(create).not.toHaveBeenCalled();
  });

  it("persists the submitted date of birth on an existing QA account after age confirmation", async () => {
    const salt = "test-salt";
    const submittedBirthDate = new Date("1990-01-01T00:00:00.000Z");
    const user = {
      id: syntheticQaUserId,
      qaTestAccount: true,
      phoneE164: "+12025550123",
      countryCode: "+1",
      dateOfBirth: submittedBirthDate,
      nickname: "UOkay member",
      avatarUrl: null,
      bio: null,
      languages: [],
      interests: [],
      status: "ACTIVE",
      lastSeenAt: new Date(),
      callAvailability: { audio: false, video: false },
    };
    const update = jest.fn(async () => user);
    const tx = {
      otpChallenge: { updateMany: jest.fn(async () => ({ count: 1 })) },
      user: { findUnique: jest.fn(async () => user), update, updateMany: jest.fn(async () => ({ count: 1 })) },
      refreshSession: { findMany: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 1 })), create: jest.fn(async () => ({ id: "session-1" })) },
    };
    const prisma = {
      otpChallenge: {
        findFirst: jest.fn(async () => ({
          id: "challenge-1",
          salt,
          codeHash: await hashOtp(syntheticQaCode, salt),
        })),
      },
      user: { findUnique: jest.fn(async (): Promise<typeof user | null> => user) },
      $transaction: jest.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const jwt = { signAsync: jest.fn(async () => "access-token") };
    const service = new AuthService(prisma as never, jwt as never);

    await service.verifyOtp({
      countryCode: "+1",
      phoneNumber: "2025550123",
      code: syntheticQaCode,
      dateOfBirth: "1990-01-01",
      ageConfirmed: true,
      termsAccepted: true,
      privacyAccepted: true,
    });

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ dateOfBirth: submittedBirthDate }),
    }));
  });

  it("fills a missing date of birth for an existing account during sign-in", async () => {
    const submittedBirthDate = new Date("1991-02-03T00:00:00.000Z");
    const existing = { id: syntheticQaUserId, qaTestAccount: true, status: "ACTIVE", dateOfBirth: null };
    const updatedUser = { ...existing, dateOfBirth: submittedBirthDate };
    const tx = {
      otpChallenge: { updateMany: jest.fn(async () => ({ count: 1 })) },
      user: {
        findUnique: jest.fn(async () => existing),
        update: jest.fn(async () => updatedUser),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      refreshSession: { findMany: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 1 })), create: jest.fn(async () => ({ id: "session-2" })) },
    };
    const prisma = {
      otpChallenge: {
        findFirst: jest.fn(async () => ({
          id: "challenge-2",
          salt: "test-salt",
          codeHash: await hashOtp(syntheticQaCode, "test-salt"),
        })),
      },
      user: {
        findUnique: jest.fn(async (): Promise<typeof existing | typeof updatedUser> => existing)
          .mockResolvedValueOnce(existing)
          .mockResolvedValueOnce(updatedUser),
      },
      $transaction: jest.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const jwt = { signAsync: jest.fn(async () => "access-token") };
    const service = new AuthService(prisma as never, jwt as never);

    await service.verifyOtp({
      countryCode: "+1",
      phoneNumber: "2025550123",
      code: syntheticQaCode,
      dateOfBirth: "1991-02-03",
      ageConfirmed: true,
      termsAccepted: true,
      privacyAccepted: true,
    });

    expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ dateOfBirth: submittedBirthDate }),
    }));
  });
});
