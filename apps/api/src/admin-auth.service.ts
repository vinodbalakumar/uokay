import { Injectable, OnModuleInit, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AdminRole } from "@prisma/client";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";
import { hashOpaqueToken, hashPassword, verifyPassword } from "./security.js";
import { canIssueQaOtpCodes } from "./qa-otp-admin-authorization.js";

@Injectable()
export class AdminAuthService implements OnModuleInit {
  private readonly attempts = new Map<string, number[]>();

  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async onModuleInit(): Promise<void> {
    if (configuration.nodeEnv === "production") {
      throw new Error("Development admin login is disabled in production.");
    }
    if (!configuration.adminEmail && !configuration.adminPassword) return;
    if (!configuration.adminEmail || !configuration.adminPassword) {
      throw new Error("Configure both ADMIN_EMAIL and ADMIN_PASSWORD, or neither, for the local admin console.");
    }

    const existing = await this.prisma.adminAccount.findUnique({ where: { email: configuration.adminEmail } });
    const credentials = await hashPassword(configuration.adminPassword);
    if (existing) {
      await this.prisma.adminAccount.update({
        where: { id: existing.id },
        data: { passwordHash: credentials.hash, passwordSalt: credentials.salt, isActive: true },
      });
    } else {
      await this.prisma.adminAccount.create({
        data: {
          email: configuration.adminEmail,
          passwordHash: credentials.hash,
          passwordSalt: credentials.salt,
          displayName: configuration.adminDisplayName,
          role: AdminRole.ADMIN,
        },
      });
    }
  }

  async login(emailInput: string, password: string, clientKey: string): Promise<{ accessToken: string; expiresIn: number; admin: { id: string; email: string; displayName: string; role: AdminRole; canIssueQaOtpCodes: boolean } }> {
    const key = `${clientKey}:${emailInput.trim().toLowerCase()}`;
    const now = Date.now();
    const recent = (this.attempts.get(key) ?? []).filter((at) => now - at < 10 * 60 * 1000);
    if (recent.length >= 8) throw new UnauthorizedException({ code: "ADMIN_LOGIN_THROTTLED", message: "Too many sign-in attempts. Wait a few minutes and try again." });
    recent.push(now);
    this.attempts.set(key, recent);

    const admin = await this.prisma.adminAccount.findUnique({ where: { email: emailInput.trim().toLowerCase() } });
    if (!admin || !admin.isActive) {
      await verifyPassword(password, "00".repeat(64), "00".repeat(16));
      throw new UnauthorizedException({ code: "ADMIN_CREDENTIALS_INVALID", message: "Email or password is incorrect." });
    }
    if (!(await verifyPassword(password, admin.passwordHash, admin.passwordSalt))) {
      throw new UnauthorizedException({ code: "ADMIN_CREDENTIALS_INVALID", message: "Email or password is incorrect." });
    }
    this.attempts.delete(key);
    const accessToken = await this.jwt.signAsync(
      { sub: admin.id, typ: "admin", role: admin.role, cv: hashOpaqueToken(`admin-credential:${admin.passwordHash}`) },
      { expiresIn: 15 * 60 },
    );
    return {
      accessToken,
      expiresIn: 15 * 60,
      admin: {
        id: admin.id,
        email: admin.email,
        displayName: admin.displayName,
        role: admin.role,
        canIssueQaOtpCodes: canIssueQaOtpCodes(admin.id, admin.role, configuration.qaOtpOwnerAdminId, configuration.nodeEnv),
      },
    };
  }
}
