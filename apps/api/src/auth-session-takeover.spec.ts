import { jest } from "@jest/globals";
import { hashOtp } from "./security.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AuthService } = await import("./auth.service.js");
const { UserAuthGuard } = await import("./user-auth.guard.js");

it("accepts the second OTP session and rejects the first device's next authenticated request", async () => {
  const salt = "synthetic-takeover-test";
  const testCode = "654321";
  const codeHash = await hashOtp(testCode, salt);
  const user = {
    id: "synthetic-user",
    phoneE164: "+12025550123",
    countryCode: "+1",
    dateOfBirth: new Date("1990-01-01"),
    nickname: "Synthetic user",
    avatarUrl: null,
    bio: null,
    languages: [],
    interests: [],
    status: "ACTIVE",
    lastSeenAt: new Date(),
    callAvailability: { audio: false, video: false },
  };
  const sessions: Array<{ id: string; userId: string; tokenHash: string; revokedAt: Date | null; expiresAt: Date }> = [];
  const sessionDb = {
    async updateMany({ where, data }: { where: { id?: string; userId: string; revokedAt: null; expiresAt?: { gt: Date } }; data: { revokedAt: Date } }) {
      const active = sessions.filter(s => s.userId === where.userId && s.revokedAt === where.revokedAt &&
        (!where.id || s.id === where.id) && (!where.expiresAt || s.expiresAt > where.expiresAt.gt));
      active.forEach(s => { s.revokedAt = data.revokedAt; });
      return { count: active.length };
    },
    async create({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) {
      const session = { id: "synthetic-session-" + (sessions.length + 1), revokedAt: null, ...data };
      sessions.push(session);
      return session;
    },
    async findUnique({ where }: { where: { tokenHash: string } }) {
      const match = sessions.find(s => s.tokenHash === where.tokenHash);
      return match ? { ...match, user } : null;
    },
    async findFirst({ where }: { where: { id: string; userId: string; revokedAt: null; expiresAt: { gt: Date } } }) {
      return sessions.find(s => s.id === where.id && s.userId === where.userId &&
        s.revokedAt === where.revokedAt && s.expiresAt > where.expiresAt.gt);
    },
  };
  let challenge = 0;
  const userDb = { async findUnique() { return user; }, async upsert() { return user; }, async updateMany() { return { count: 1 }; } };
  const tx = { otpChallenge: { async updateMany() { return { count: 1 }; } }, user: userDb, refreshSession: sessionDb };
  const prisma = {
    user: userDb,
    refreshSession: sessionDb,
    otpChallenge: { async findFirst() { return { id: "challenge-" + (++challenge), salt, codeHash }; } },
    async $transaction(callback: (transaction: typeof tx) => unknown) { return callback(tx); },
  };
  const jwt = {
    async signAsync(claims: { sid: string }) { return claims.sid; },
    async verifyAsync(sid: string) { return { sub: user.id, sid, typ: "user" }; },
  };
  const service = new AuthService(prisma as never, jwt as never);
  const guard = new UserAuthGuard(jwt as never, prisma as never);
  const check = (accessToken: string) => guard.canActivate({
    switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: "Bearer " + accessToken } }) }),
  } as never);
  const input = { countryCode: "+1", phoneNumber: "2025550123", code: testCode, ageConfirmed: true, termsAccepted: true, privacyAccepted: true } as const;
  const deviceA = await service.verifyOtp(input);
  await expect(check(deviceA.accessToken)).resolves.toBe(true);
  const rotatedDeviceA = await service.refresh(deviceA.refreshToken);
  await expect(check(rotatedDeviceA.accessToken)).resolves.toBe(true);
  const deviceB = await service.verifyOtp(input);
  await expect(check(deviceA.accessToken)).rejects.toMatchObject({ response: { code: "AUTH_INVALID" } });
  await expect(check(rotatedDeviceA.accessToken)).rejects.toMatchObject({ response: { code: "AUTH_INVALID" } });
  await expect(service.refresh(rotatedDeviceA.refreshToken)).rejects.toMatchObject({ response: { code: "REFRESH_INVALID" } });
  await service.logout(user.id, rotatedDeviceA.accessToken);
  await expect(check(deviceB.accessToken)).resolves.toBe(true);
  expect(sessions.filter(session => session.revokedAt === null)).toHaveLength(1);
});
