import { ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { AdminRole, Prisma } from "@prisma/client";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";
import { hashOtp } from "./security.js";
import { readQaOtpCredentials } from "./qa-otp-credentials.js";
import { canIssueQaOtpCodes, getQaOtpAdminTarget, isQaOtpAdminTargetSuffix, QA_OTP_ADMIN_TARGETS, QA_OTP_ADMIN_TARGET_SUFFIXES, type QaOtpAdminTargetSuffix } from "./qa-otp-admin-authorization.js";

type QaOtpAdminActor = { id: string; role: AdminRole };
type TargetCredential = { phoneE164: string; suffix: QaOtpAdminTargetSuffix; userId: string | null; enrollment: boolean };
type TargetUser = { id: string; status: string; qaTestAccount: boolean; acceptedTermsAt: Date | null };

@Injectable()
export class QaOtpAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async listTargets(actor: QaOtpAdminActor): Promise<Array<{ suffix: QaOtpAdminTargetSuffix; available: boolean }>> {
    this.assertOwner(actor);
    const credentials = await this.readApprovedCredentials();
    const targets = await Promise.all(QA_OTP_ADMIN_TARGET_SUFFIXES.map(async (suffix) => {
      const credential = credentials.find((item) => item.suffix === suffix);
      if (!credential) return { suffix, available: false };
      const user = await this.prisma.user.findUnique({
        where: { phoneE164: credential.phoneE164 },
        select: { id: true, status: true, qaTestAccount: true, acceptedTermsAt: true },
      });
      return { suffix, available: this.isEligible(user, credential) };
    }));
    return targets;
  }

  async issue(actor: QaOtpAdminActor, suffixInput: string): Promise<{ suffix: QaOtpAdminTargetSuffix; code: string; expiresAt: string }> {
    this.assertOwner(actor);
    if (!isQaOtpAdminTargetSuffix(suffixInput)) throw new NotFoundException({ code: "QA_OTP_TARGET_UNAVAILABLE", message: "That approved QA account is unavailable." });

    const target = getQaOtpAdminTarget(suffixInput);
    const credential = target && (await this.readApprovedCredentials()).find((item) => item.phoneE164 === target.phoneE164);
    if (!credential) throw new NotFoundException({ code: "QA_OTP_TARGET_UNAVAILABLE", message: "That approved QA account is unavailable." });
    const currentUser = await this.prisma.user.findUnique({
      where: { phoneE164: credential.phoneE164 },
      select: { id: true, status: true, qaTestAccount: true, acceptedTermsAt: true },
    });
    if (!this.isEligible(currentUser, credential)) throw new NotFoundException({ code: "QA_OTP_TARGET_UNAVAILABLE", message: "That approved QA account is unavailable." });

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const salt = randomBytes(16).toString("hex");
    const codeHash = await hashOtp(code, salt);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${credential.phoneE164}, 7102026)) IS NULL AS "locked"`;
        const user = await tx.user.findUnique({
          where: { phoneE164: credential.phoneE164 },
          select: { id: true, status: true, qaTestAccount: true, acceptedTermsAt: true },
        });
        if (!this.isEligible(user, credential) || user?.id !== currentUser?.id) {
          throw new NotFoundException({ code: "QA_OTP_TARGET_UNAVAILABLE", message: "That approved QA account is unavailable." });
        }
        const active = await tx.otpChallenge.findFirst({
          where: { phoneE164: credential.phoneE164, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
          select: { id: true },
        });
        if (active) throw new ConflictException({ code: "QA_OTP_ALREADY_ACTIVE", message: "A code is already active for this account. Wait for it to expire or be used." });

        const challengeId = randomUUID();
        await tx.otpChallenge.create({ data: { id: challengeId, phoneE164: credential.phoneE164, codeHash, salt, expiresAt } });
        await tx.adminAuditLog.create({ data: {
          adminId: actor.id,
          action: "QA_OTP_CODE_ISSUED",
          targetType: "QaOtpChallenge",
          targetId: challengeId,
          metadata: { accountSuffix: suffixInput, expiresAt: expiresAt.toISOString() },
        } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 10_000 });
    } catch (error) {
      if (error instanceof ConflictException || error instanceof NotFoundException) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        throw new ConflictException({ code: "QA_OTP_ISSUE_RACED", message: "Another code request is in progress. Refresh and try again." });
      }
      throw error;
    }
    return { suffix: suffixInput, code, expiresAt: expiresAt.toISOString() };
  }

  private assertOwner(actor: QaOtpAdminActor): void {
    if (!canIssueQaOtpCodes(actor.id, actor.role, configuration.qaOtpOwnerAdminId, configuration.nodeEnv)) {
      throw new ForbiddenException({ code: "QA_OTP_OWNER_REQUIRED", message: "Only the configured development QA owner can issue QA sign-in codes." });
    }
  }

  private async readApprovedCredentials(): Promise<TargetCredential[]> {
    try {
      const credentials = await readQaOtpCredentials(configuration.qaOtpCredentialsFile);
      const matches = QA_OTP_ADMIN_TARGETS.flatMap<TargetCredential>((target): TargetCredential[] => {
        const found = credentials.filter((credential) => credential.phoneE164 === target.phoneE164);
        if (found.length > 1) throw new Error("Ambiguous approved QA target.");
        if (found.length !== 1 || !found[0]) return [];
        if (found[0].enrollment === true) {
          return found[0].userId === null
            ? [{ phoneE164: found[0].phoneE164, suffix: target.suffix, userId: null, enrollment: true }]
            : [];
        }
        if (found[0].userId === null) return [];
        return [{ phoneE164: found[0].phoneE164, suffix: target.suffix, userId: found[0].userId, enrollment: false }];
      });
      return matches;
    } catch {
      throw new ServiceUnavailableException({ code: "QA_OTP_CREDENTIALS_UNAVAILABLE", message: "Protected QA sign-in credentials are unavailable." });
    }
  }

  private isEligible(user: TargetUser | null, credential: TargetCredential): boolean {
    if (credential.enrollment) {
      return user === null || (user.status === "ACTIVE" && user.qaTestAccount);
    }
    return Boolean(user && user.id === credential.userId && user.status === "ACTIVE" && user.qaTestAccount && user.acceptedTermsAt);
  }
}
