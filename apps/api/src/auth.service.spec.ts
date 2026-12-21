import { jest } from "@jest/globals";
import { hashOtp } from "./security.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AuthService } = await import("./auth.service.js");

describe("AuthService", () => {
  it("persists the submitted date of birth when creating an account after age confirmation", async () => {
    const salt = "test-salt";
    const submittedBirthDate = new Date("1990-01-01T00:00:00.000Z");
    const user = {
      id: "user-1",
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
    const upsert = jest.fn(async () => user);
    const tx = {
      otpChallenge: { updateMany: jest.fn(async () => ({ count: 1 })) },
      user: { findUnique: jest.fn(async () => null), upsert, updateMany: jest.fn(async () => ({ count: 1 })) },
      refreshSession: { findMany: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 1 })), create: jest.fn(async () => ({ id: "session-1" })) },
    };
    const prisma = {
      otpChallenge: {
        findFirst: jest.fn(async () => ({
          id: "challenge-1",
          salt,
          codeHash: await hashOtp("123456", salt),
        })),
      },
      user: { findUnique: jest.fn(async (): Promise<typeof user | null> => null).mockResolvedValueOnce(null).mockResolvedValueOnce(user) },
      $transaction: jest.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const jwt = { signAsync: jest.fn(async () => "access-token") };
    const service = new AuthService(prisma as never, jwt as never);

    await service.verifyOtp({
      countryCode: "+1",
      phoneNumber: "2025550123",
      code: "123456",
      dateOfBirth: "1990-01-01",
      ageConfirmed: true,
      termsAccepted: true,
      privacyAccepted: true,
    });

    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ dateOfBirth: submittedBirthDate }),
    }));
  });

  it("fills a missing date of birth for an existing account during sign-in", async () => {
    const submittedBirthDate = new Date("1991-02-03T00:00:00.000Z");
    const existing = { id: "user-2", status: "ACTIVE", dateOfBirth: null };
    const updatedUser = { ...existing, dateOfBirth: submittedBirthDate };
    const tx = {
      otpChallenge: { updateMany: jest.fn(async () => ({ count: 1 })) },
      user: {
        findUnique: jest.fn(async () => existing),
        upsert: jest.fn(async () => updatedUser),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      refreshSession: { findMany: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 1 })), create: jest.fn(async () => ({ id: "session-2" })) },
    };
    const prisma = {
      otpChallenge: {
        findFirst: jest.fn(async () => ({
          id: "challenge-2",
          salt: "test-salt",
          codeHash: await hashOtp("123456", "test-salt"),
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
      code: "123456",
      dateOfBirth: "1991-02-03",
      ageConfirmed: true,
      termsAccepted: true,
      privacyAccepted: true,
    });

    expect(tx.user.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ dateOfBirth: submittedBirthDate }),
    }));
  });
});
