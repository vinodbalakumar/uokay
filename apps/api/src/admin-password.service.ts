import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common";
import { hashPassword, verifyPassword } from "./security.js";
import { PrismaService } from "./prisma.service.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

@Injectable()
export class AdminPasswordService {
  private readonly failedAttempts = new Map<string, { startedAt: number; count: number; blockedUntil: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async changePassword(adminId: string, currentPassword: string, newPassword: string, confirmation: string): Promise<{ changed: true; reauthenticate: true }> {
    if (newPassword.length < 16 || newPassword.length > 256) {
      throw new BadRequestException({ code: "ADMIN_PASSWORD_POLICY", message: "Use a new password between 16 and 256 characters." });
    }
    if (newPassword !== confirmation) {
      throw new BadRequestException({ code: "ADMIN_PASSWORD_CONFIRMATION", message: "The new password confirmation does not match." });
    }

    this.requireAttemptAllowed(adminId);
    const account = await this.prisma.adminAccount.findFirst({
      where: { id: adminId, isActive: true },
      select: { id: true, passwordHash: true, passwordSalt: true },
    });
    if (!account) throw new UnauthorizedException({ code: "ADMIN_AUTH_INVALID", message: "Admin session is invalid or expired." });

    if (!(await verifyPassword(currentPassword, account.passwordHash, account.passwordSalt))) {
      this.recordFailure(adminId);
      throw new BadRequestException({ code: "ADMIN_CURRENT_PASSWORD_INVALID", message: "The current password was not accepted." });
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException({ code: "ADMIN_PASSWORD_UNCHANGED", message: "Choose a new password that differs from the current password." });
    }

    const credentials = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
        const updated = await tx.adminAccount.updateMany({
          where: {
            id: account.id,
            isActive: true,
            passwordHash: account.passwordHash,
            passwordSalt: account.passwordSalt,
          },
          data: { passwordHash: credentials.hash, passwordSalt: credentials.salt },
        });
        if (updated.count !== 1) throw new ConflictException({ code: "ADMIN_PASSWORD_CHANGED_CONCURRENTLY", message: "The password changed in another request. Sign in again and retry." });
        await tx.adminAuditLog.create({
          data: {
            adminId: account.id,
            action: "ADMIN_PASSWORD_CHANGED",
            targetType: "AdminAccount",
            targetId: account.id,
            metadata: { method: "self_service" },
          },
        });
    });
    this.failedAttempts.delete(adminId);
    return { changed: true, reauthenticate: true };
  }

  private requireAttemptAllowed(adminId: string): void {
    const now = Date.now();
    const state = this.failedAttempts.get(adminId);
    if (state?.blockedUntil && now < state.blockedUntil) {
      throw new HttpException({ code: "ADMIN_PASSWORD_CHANGE_THROTTLED", message: "Too many incorrect current-password attempts. Wait before trying again." }, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!state || now - state.startedAt >= WINDOW_MS || (state.blockedUntil > 0 && now >= state.blockedUntil)) {
      this.failedAttempts.set(adminId, { startedAt: now, count: 0, blockedUntil: 0 });
    }
  }

  private recordFailure(adminId: string): void {
    const now = Date.now();
    const state = this.failedAttempts.get(adminId) ?? { startedAt: now, count: 0, blockedUntil: 0 };
    state.count += 1;
    if (state.count >= MAX_FAILURES) state.blockedUntil = now + WINDOW_MS;
    this.failedAttempts.set(adminId, state);
  }
}
