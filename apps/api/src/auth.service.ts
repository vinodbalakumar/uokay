import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { AuthSession, OtpRequestResult, OtpVerifyResult } from "@uokay/contracts";
import { Prisma, type User } from "@prisma/client";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";
import { NotificationsService } from "./notifications.service.js";
import { offlineTransitionKey } from "./presence-transition.js";
import { equalHex, hashOtp, hashOpaqueToken } from "./security.js";
import { assertAccountCanSignIn, calculateAge, parseDateOnly, toAuthenticatedUserProfile } from "./users.js";
import { normalizePhone } from "./phone.js";
import { LocalOtpRateLimiter } from "./auth-rate-limit.js";
import { readQaOtpCredential } from "./qa-otp-credentials.js";
import { withUtcLocationTimestamps } from "./location-timestamps.js";
import { encryptQaOtp } from "./qa-otp-readback.js";
import type { OtpRequestDto, OtpVerifyDto } from "./dto.js";

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly otpRateLimiter = new LocalOtpRateLimiter();

  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, @Optional() private readonly notifications?: NotificationsService) {}

  async onModuleInit(): Promise<void> {
    if (configuration.nodeEnv === "production") {
      throw new Error("Local OTP authentication is disabled in production.");
    }
  }

  async requestOtp(input: OtpRequestDto, requesterIp: string): Promise<OtpRequestResult> {
    const phoneE164 = normalizePhone(input.countryCode, input.phoneNumber);
    const networkKey = createHash("sha256").update(requesterIp).digest("hex");
    if (this.otpRateLimiter.consume(phoneE164, networkKey)) {
      throw new BadRequestException({ code: "OTP_RATE_LIMITED", message: "Please wait before requesting another code." });
    }

    const qaCredential = await this.qaCredentialFor(phoneE164);
    if (!qaCredential) throw this.otpUnavailable();
    const existing = await this.prisma.user.findUnique({ where: { phoneE164 }, select: { id: true, status: true, qaTestAccount: true } });
    if (qaCredential.userId !== null) {
      if (existing?.id !== qaCredential.userId || existing.status !== "ACTIVE" || existing.qaTestAccount !== true) throw this.otpUnavailable();
    } else if (qaCredential.enrollment !== true || (existing && (existing.status !== "ACTIVE" || existing.qaTestAccount !== true))) {
      throw this.otpUnavailable();
    }

    // The app request is the source of a QA challenge. Admin can only read
    // this exact active challenge through the separately guarded owner route.
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${phoneE164}, 7102026)) IS NULL AS "locked"`;
        const now = new Date();
        await tx.otpChallenge.updateMany({
          where: { phoneE164, qaCodeCiphertext: { not: null }, OR: [{ consumedAt: { not: null } }, { expiresAt: { lte: now } }, { attempts: { gte: 5 } }] },
          data: { qaCodeCiphertext: null, qaCodeNonce: null, qaCodeTag: null },
        });
        const active = await tx.otpChallenge.findFirst({
          where: { phoneE164, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
          select: { id: true, expiresAt: true },
          orderBy: { createdAt: "desc" },
        });
        if (active) return { delivery: "QA_SIMULATION", expiresIn: Math.max(1, Math.ceil((active.expiresAt.getTime() - now.getTime()) / 1000)) };

        const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
        const salt = randomBytes(16).toString("hex");
        const codeHash = await hashOtp(code, salt);
        const id = randomUUID();
        const encrypted = encryptQaOtp(code, configuration.qaOtpReadbackKey, id, phoneE164);
        const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);
        await tx.otpChallenge.create({ data: {
          id, phoneE164, codeHash, salt, expiresAt,
          qaCodeCiphertext: encrypted.ciphertext,
          qaCodeNonce: encrypted.nonce,
          qaCodeTag: encrypted.tag,
        } });
        return { delivery: "QA_SIMULATION", expiresIn: 300 };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 10_000 });
    } catch (error) {
      if (error instanceof Error && error.message === "Protected QA OTP readback is unavailable.") throw this.otpUnavailable();
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        throw new BadRequestException({ code: "OTP_RATE_LIMITED", message: "Please wait before requesting another code." });
      }
      throw error;
    }
  }

  async verifyOtp(input: OtpVerifyDto, supportsSessionSwitch = false): Promise<OtpVerifyResult> {
    const phoneE164 = normalizePhone(input.countryCode, input.phoneNumber);
    // Only a protected, per-account QA credential can authorize this adapter.
    // Six-digit values are accepted only when a current salted one-use
    // challenge exists; the public request route never returns a code.
    if (!/^(?:\d{6}|[A-Za-z0-9_-]{43})$/.test(input.code)) {
      throw new UnauthorizedException({ code: "OTP_INVALID", message: "The code is invalid or has expired." });
    }
    const qaCredential = await this.qaCredentialFor(phoneE164);
    if (!qaCredential) {
      throw new UnauthorizedException({ code: "OTP_INVALID", message: "The code is invalid or has expired." });
    }
    const now = new Date();
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phoneE164, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
      orderBy: { createdAt: "desc" },
    });
    if (!challenge) {
      throw new UnauthorizedException({ code: "OTP_INVALID", message: "The code is invalid or has expired." });
    }

    const codeHash = await hashOtp(input.code, challenge.salt);
    if (!equalHex(codeHash, challenge.codeHash)) {
      await this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: {
        attempts: { increment: 1 },
        ...(challenge.attempts >= 4 ? { qaCodeCiphertext: null, qaCodeNonce: null, qaCodeTag: null } : {}),
      } });
      throw new UnauthorizedException({ code: "OTP_INVALID", message: "The code is invalid or has expired." });
    }

    const submittedBirthDate = input.dateOfBirth ? parseDateOnly(input.dateOfBirth) : null;
    if (input.dateOfBirth && (!submittedBirthDate || submittedBirthDate.getTime() >= now.getTime())) {
      throw new BadRequestException({ code: "DATE_OF_BIRTH_INVALID", message: "Enter a valid date of birth." });
    }
    if (input.ageConfirmed !== true) {
      throw new BadRequestException({ code: "AGE_CONFIRMATION_REQUIRED", message: "Confirm that you are at least 18 years old." });
    }
    if (input.termsAccepted !== true || input.privacyAccepted !== true) {
      throw new BadRequestException({ code: "LEGAL_CONSENT_REQUIRED", message: "Accept the Terms of Use and Privacy Policy to continue." });
    }

    const existing = await this.prisma.user.findUnique({ where: { phoneE164 } });
    const effectiveBirthDate = existing?.dateOfBirth ?? submittedBirthDate;
    if (effectiveBirthDate && calculateAge(effectiveBirthDate, now) < 18) {
      throw new ForbiddenException({ code: "AGE_RESTRICTED", message: "UOkay is available only to adults aged 18 or older." });
    }

    const outcome = await this.prisma.$transaction(async (tx): Promise<
      | { switchRequired: true; confirmationToken: string; deviceLabel: "another device"; expiresIn: number }
      | { user: User; sessionId: string; refreshToken: string }
    > => {
      const consume = await tx.otpChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
        data: { consumedAt: now, qaCodeCiphertext: null, qaCodeNonce: null, qaCodeTag: null },
      });
      if (consume.count !== 1) {
        throw new UnauthorizedException({ code: "OTP_ALREADY_USED", message: "That code has already been used. Request another one." });
      }

      const currentUser = await tx.user.findUnique({ where: { phoneE164 } });
      let user: User;
      if (!currentUser) {
        if (qaCredential.userId !== null || qaCredential.enrollment !== true) {
          throw new UnauthorizedException({ code: "OTP_INVALID", message: "The code is invalid or has expired." });
        }
        user = await tx.user.create({ data: {
          phoneE164,
          countryCode: input.countryCode,
          qaTestAccount: true,
          dateOfBirth: submittedBirthDate,
          lastSeenAt: now,
          ageSelfConfirmedAt: now,
          acceptedTermsAt: now,
          acceptedTermsVersion: configuration.termsVersion,
          acceptedPrivacyAt: now,
          acceptedPrivacyVersion: configuration.privacyVersion,
        } });
      } else {
        if (currentUser.qaTestAccount !== true ||
            (qaCredential.userId !== null && currentUser.id !== qaCredential.userId) ||
            (qaCredential.userId === null && qaCredential.enrollment !== true)) {
          throw new UnauthorizedException({ code: "OTP_INVALID", message: "The code is invalid or has expired." });
        }
        assertAccountCanSignIn(currentUser.status);
        user = await tx.user.update({
          where: { id: currentUser.id },
          data: {
            dateOfBirth: currentUser.dateOfBirth ?? submittedBirthDate,
            lastSeenAt: now,
            offlineSinceAt: currentUser.presencePreference === "OFFLINE" ? currentUser.offlineSinceAt : null,
            ageSelfConfirmedAt: now,
            acceptedTermsAt: now,
            acceptedTermsVersion: configuration.termsVersion,
            acceptedPrivacyAt: now,
            acceptedPrivacyVersion: configuration.privacyVersion,
          },
        });
      }
      const transitionKey = offlineTransitionKey(user, now);
      // Updating the account row serializes OTP takeovers against refresh and
      // logout operations for this account. Keep this inside the same transaction.
      await tx.user.updateMany({ where: { id: user.id }, data: { lastSeenAt: now } });
      const activeSessions = await tx.refreshSession.findMany({
        where: { userId: user.id, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 2,
        select: { id: true },
      });
      if (activeSessions.length > 0) {
        if (!supportsSessionSwitch) {
          throw new ConflictException({ code: "SESSION_SWITCH_UPDATE_REQUIRED", message: "Update UOkay to safely switch your sign-in to this device." });
        }
        const observedSessionId = activeSessions.at(0)?.id;
        if (!observedSessionId) throw new UnauthorizedException({ code: "SESSION_SWITCH_STALE", message: "The other sign-in changed. Verify your code again." });
        const confirmationToken = randomBytes(32).toString("base64url");
        await tx.sessionSwitchChallenge.create({ data: {
          tokenHash: hashOpaqueToken(confirmationToken),
          userId: user.id,
          observedSessionId,
          expiresAt: new Date(now.getTime() + 3 * 60 * 1000),
        } });
        return { switchRequired: true, confirmationToken, deviceLabel: "another device", expiresIn: 180 };
      }
      const refreshToken = randomBytes(32).toString("base64url");
      const refreshSession = await tx.refreshSession.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(refreshToken),
        },
      });
      if (transitionKey) await this.notifications?.recordFavouriteAvailableInTransaction(tx, user.id, transitionKey, now);
      return { user, sessionId: refreshSession.id, refreshToken };
    });

    if ("switchRequired" in outcome) return outcome;
    return this.makeSession(outcome.user, outcome.sessionId, outcome.refreshToken);
  }

  private async qaCredentialFor(phoneE164: string) {
    if (configuration.nodeEnv !== "development" && configuration.nodeEnv !== "test") return null;
    const credentialsFile = process.env.QA_OTP_CREDENTIALS_FILE?.trim() || configuration.qaOtpCredentialsFile;
    if (!credentialsFile) return null;
    try {
      return await readQaOtpCredential(credentialsFile, phoneE164);
    } catch {
      throw this.otpUnavailable();
    }
  }

  private otpUnavailable() {
    return new ServiceUnavailableException({ code: "OTP_DELIVERY_UNAVAILABLE", message: "Sign-in codes are unavailable right now." });
  }

  async confirmSessionSwitch(confirmationToken: string): Promise<AuthSession> {
    const tokenHash = hashOpaqueToken(confirmationToken);
    const now = new Date();
    const refreshToken = randomBytes(32).toString("base64url");
    const result = await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.sessionSwitchChallenge.findUnique({ where: { tokenHash } });
      if (!challenge || challenge.consumedAt || challenge.expiresAt <= now) {
        throw new UnauthorizedException({ code: "SESSION_SWITCH_INVALID", message: "This sign-in confirmation expired. Verify your code again." });
      }
      const user = await tx.user.findUnique({ where: { id: challenge.userId } });
      assertAccountCanSignIn(user?.status);
      // This row update serializes switch confirmation against refresh, logout,
      // and a second switch confirmation for the same account.
      await tx.user.updateMany({ where: { id: challenge.userId }, data: { lastSeenAt: now } });
      const active = await tx.refreshSession.findMany({
        where: { userId: challenge.userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        take: 2,
        select: { id: true },
      });
      const activeSessionId = active.at(0)?.id;
      if (active.length !== 1 || !activeSessionId || activeSessionId !== challenge.observedSessionId) {
        throw new UnauthorizedException({ code: "SESSION_SWITCH_STALE", message: "The other sign-in changed. Verify your code again." });
      }
      const consumed = await tx.sessionSwitchChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now }, observedSessionId: challenge.observedSessionId },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) throw new UnauthorizedException({ code: "SESSION_SWITCH_INVALID", message: "This sign-in confirmation was already used." });
      const revoked = await tx.refreshSession.updateMany({
        where: { id: challenge.observedSessionId, userId: challenge.userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        data: { revokedAt: now, revokedReason: "SESSION_SWITCH" },
      });
      if (revoked.count !== 1) throw new UnauthorizedException({ code: "SESSION_SWITCH_STALE", message: "The other sign-in changed. Verify your code again." });
      await tx.nativePushRegistration.deleteMany({ where: { sessionId: challenge.observedSessionId } });
      const created = await tx.refreshSession.create({ data: {
        userId: challenge.userId,
        tokenHash: hashOpaqueToken(refreshToken),
      } });
      return { user, sessionId: created.id };
    });
    return this.makeSession(result.user!, result.sessionId, refreshToken);
  }

  async refresh(refreshToken: string): Promise<AuthSession> {
    const tokenHash = hashOpaqueToken(refreshToken);
    const now = new Date();
    const existing = await this.prisma.refreshSession.findUnique({ where: { tokenHash }, include: { user: true } });
    if (existing?.revokedReason === "SESSION_SWITCH") {
      throw new UnauthorizedException({ code: "SESSION_REPLACED", message: "Your UOkay account was signed in on another device. You’ve been signed out here." });
    }
    if (!existing || existing.revokedAt || (existing.expiresAt !== null && existing.expiresAt <= now) || existing.user.status !== "ACTIVE") {
      throw new UnauthorizedException({ code: "REFRESH_INVALID", message: "Your session expired. Sign in again." });
    }

    const nextRefreshToken = randomBytes(32).toString("base64url");
    const transitionKey = offlineTransitionKey(existing.user, now);
    const nextSession = await this.prisma.$transaction(async (tx) => {
      await tx.user.updateMany({ where: { id: existing.userId }, data: { lastSeenAt: now, offlineSinceAt: existing.user.presencePreference === "OFFLINE" ? existing.user.offlineSinceAt : null } });
      const revoked = await tx.refreshSession.updateMany({
        where: { id: existing.id, userId: existing.userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        data: { revokedAt: now, revokedReason: "REFRESH_ROTATED" },
      });
      if (revoked.count !== 1) {
        throw new UnauthorizedException({ code: "REFRESH_REPLAYED", message: "This refresh token has already been used." });
      }
      const created = await tx.refreshSession.create({
        data: {
          userId: existing.userId,
          tokenHash: hashOpaqueToken(nextRefreshToken),
        },
      });
      await tx.nativePushRegistration.updateMany({ where: { sessionId: existing.id }, data: { sessionId: created.id } });
      if (transitionKey) await this.notifications?.recordFavouriteAvailableInTransaction(tx, existing.userId, transitionKey, now);
      return created;
    });

    return this.makeSession(existing.user, nextSession.id, nextRefreshToken);
  }

  async logout(userId: string, sessionId: string): Promise<{ revoked: true }> {
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.user.updateMany({ where: { id: userId }, data: { lastSeenAt: now } });
      await tx.refreshSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: "USER_LOGOUT" },
      });
      await tx.nativePushRegistration.deleteMany({ where: { userId, sessionId } });
    });
    return { revoked: true };
  }

  async markRecentlyActive(userId: string): Promise<void> {
    const staleBefore = new Date(Date.now() - 60_000);
    await this.prisma.user.updateMany({
      where: { id: userId, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: staleBefore } }] },
      data: { lastSeenAt: new Date() },
    });
  }

  private async makeSession(user: User, sessionId: string, refreshToken: string): Promise<AuthSession> {
    const profile = await this.prisma.user.findUnique({ where: { id: user.id }, include: {
      defaultAvatar: true,
      initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
      receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
    } });
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, sid: sessionId, typ: "user" },
      { expiresIn: configuration.accessTokenTtlSeconds },
    );
    return {
      accessToken,
      refreshToken,
      expiresIn: configuration.accessTokenTtlSeconds,
      user: toAuthenticatedUserProfile(await withUtcLocationTimestamps(this.prisma, profile ?? user)),
    };
  }
}
