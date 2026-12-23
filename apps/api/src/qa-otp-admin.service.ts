import { ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { AdminRole, Prisma } from "@prisma/client";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";
import { decryptQaOtp } from "./qa-otp-readback.js";
import { readQaOtpCredentials } from "./qa-otp-credentials.js";
import { canIssueQaOtpCodes, getQaOtpAdminTarget, isQaOtpAdminTargetSuffix, QA_OTP_ADMIN_TARGETS, QA_OTP_ADMIN_TARGET_SUFFIXES, type QaOtpAdminTargetSuffix } from "./qa-otp-admin-authorization.js";

type QaOtpAdminActor = { id: string; role: AdminRole };
type TargetCredential = { phoneE164: string; suffix: QaOtpAdminTargetSuffix; userId: string | null; enrollment: boolean };
type TargetUser = { id: string; status: string; qaTestAccount: boolean; acceptedTermsAt: Date | null };
export type QaOtpTargetStatus = "NONE" | "ACTIVE" | "UNAVAILABLE" | "EXPIRED" | "USED" | "LOCKED";

@Injectable()
export class QaOtpAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async listTargets(actor: QaOtpAdminActor): Promise<Array<{ suffix: QaOtpAdminTargetSuffix; available: boolean; challengeStatus: QaOtpTargetStatus; expiresAt: string | null }>> {
    this.assertOwner(actor);
    const credentials = await this.readApprovedCredentials();
    const now = new Date();
    return Promise.all(QA_OTP_ADMIN_TARGET_SUFFIXES.map(async (suffix) => {
      const credential = credentials.find((item) => item.suffix === suffix);
      if (!credential) return { suffix, available: false, challengeStatus: "NONE", expiresAt: null };
      const user = await this.prisma.user.findUnique({
        where: { phoneE164: credential.phoneE164 },
        select: { id: true, status: true, qaTestAccount: true, acceptedTermsAt: true },
      });
      const available = this.isEligible(user, credential);
      if (!available) return { suffix, available: false, challengeStatus: "NONE", expiresAt: null };
      const challenge = await this.prisma.otpChallenge.findFirst({
        where: { phoneE164: credential.phoneE164 },
        orderBy: { createdAt: "desc" },
        select: { expiresAt: true, consumedAt: true, attempts: true, qaCodeCiphertext: true, qaCodeNonce: true, qaCodeTag: true },
      });
      if (!challenge) return { suffix, available: true, challengeStatus: "NONE", expiresAt: null };
      const status: QaOtpTargetStatus = challenge.consumedAt ? "USED" : challenge.attempts >= 5 ? "LOCKED" : challenge.expiresAt <= now ? "EXPIRED" :
        (challenge.qaCodeCiphertext && challenge.qaCodeNonce && challenge.qaCodeTag ? "ACTIVE" : "UNAVAILABLE");
      return { suffix, available: true, challengeStatus: status, expiresAt: status === "ACTIVE" || status === "UNAVAILABLE" ? challenge.expiresAt.toISOString() : null };
    }));
  }

  async readActiveChallenge(actor: QaOtpAdminActor, suffixInput: string): Promise<{ suffix: QaOtpAdminTargetSuffix; code: string; expiresAt: string }> {
    this.assertOwner(actor);
    if (!isQaOtpAdminTargetSuffix(suffixInput)) throw this.unavailableTarget();
    const target = getQaOtpAdminTarget(suffixInput);
    const credential = target && (await this.readApprovedCredentials()).find((item) => item.phoneE164 === target.phoneE164);
    if (!credential) throw this.unavailableTarget();
    const currentUser = await this.prisma.user.findUnique({
      where: { phoneE164: credential.phoneE164 },
      select: { id: true, status: true, qaTestAccount: true, acceptedTermsAt: true },
    });
    if (!this.isEligible(currentUser, credential)) throw this.unavailableTarget();

    const now = new Date();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "otp_challenges"
          WHERE "phoneE164" = ${credential.phoneE164}
            AND "consumedAt" IS NULL AND "expiresAt" > ${now} AND "attempts" < 5
          ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE
        `;
        const challengeId = locked[0]?.id;
        if (!challengeId) throw new ConflictException({ code: "QA_OTP_NO_ACTIVE_CHALLENGE", message: "Request a new code in the app first." });
        const challenge = await tx.otpChallenge.findUnique({ where: { id: challengeId } });
        if (!challenge || !challenge.qaCodeCiphertext || !challenge.qaCodeNonce || !challenge.qaCodeTag) {
          throw new ConflictException({ code: "QA_OTP_READBACK_UNAVAILABLE", message: "This active challenge has no protected owner readback. Request a new code in the app." });
        }
        const code = decryptQaOtp({ ciphertext: challenge.qaCodeCiphertext, nonce: challenge.qaCodeNonce, tag: challenge.qaCodeTag }, configuration.qaOtpReadbackKey, challenge.id, challenge.phoneE164);
        await tx.adminAuditLog.create({ data: {
          adminId: actor.id,
          action: "QA_OTP_CODE_READBACK",
          targetType: "QaOtpChallenge",
          targetId: challenge.id,
          metadata: { accountSuffix: suffixInput, expiresAt: challenge.expiresAt.toISOString() },
        } });
        return { suffix: suffixInput, code, expiresAt: challenge.expiresAt.toISOString() };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 10_000 });
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (error instanceof Error) throw new ServiceUnavailableException({ code: "QA_OTP_READBACK_UNAVAILABLE", message: "Protected QA code readback is unavailable." });
      throw error;
    }
  }

  private assertOwner(actor: QaOtpAdminActor): void {
    if (!canIssueQaOtpCodes(actor.id, actor.role, configuration.qaOtpOwnerAdminId, configuration.nodeEnv)) {
      throw new ForbiddenException({ code: "QA_OTP_OWNER_REQUIRED", message: "Only the configured development QA owner can view QA sign-in codes." });
    }
  }

  private async readApprovedCredentials(): Promise<TargetCredential[]> {
    try {
      const credentials = await readQaOtpCredentials(configuration.qaOtpCredentialsFile);
      return QA_OTP_ADMIN_TARGETS.flatMap<TargetCredential>((target): TargetCredential[] => {
        const found = credentials.filter((credential) => credential.phoneE164 === target.phoneE164);
        if (found.length > 1) throw new Error("Ambiguous approved QA target.");
        if (found.length !== 1 || !found[0]) return [];
        if (found[0].enrollment === true) {
          return found[0].userId === null ? [{ phoneE164: found[0].phoneE164, suffix: target.suffix, userId: null, enrollment: true }] : [];
        }
        if (found[0].userId === null) return [];
        return [{ phoneE164: found[0].phoneE164, suffix: target.suffix, userId: found[0].userId, enrollment: false }];
      });
    } catch {
      throw new ServiceUnavailableException({ code: "QA_OTP_CREDENTIALS_UNAVAILABLE", message: "Protected QA sign-in credentials are unavailable." });
    }
  }

  private isEligible(user: TargetUser | null, credential: TargetCredential): boolean {
    if (credential.enrollment) return user === null || (user.status === "ACTIVE" && user.qaTestAccount);
    return Boolean(user && user.id === credential.userId && user.status === "ACTIVE" && user.qaTestAccount && user.acceptedTermsAt);
  }

  private unavailableTarget(): NotFoundException {
    return new NotFoundException({ code: "QA_OTP_TARGET_UNAVAILABLE", message: "That approved QA account is unavailable." });
  }
}
