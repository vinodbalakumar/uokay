import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common";
import { hashPassword, verifyPassword } from "./security.js";
import { configuration } from "./config.js";
import type { CreateAdminAccountDto } from "./admin-password.dto.js";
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

    this.beginAttempt(adminId);
    const account = await this.prisma.adminAccount.findFirst({
      where: { id: adminId, isActive: true },
      select: { id: true, passwordHash: true, passwordSalt: true },
    });
    if (!account) throw new UnauthorizedException({ code: "ADMIN_AUTH_INVALID", message: "Admin session is invalid or expired." });

    if (!(await verifyPassword(currentPassword, account.passwordHash, account.passwordSalt))) {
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

  async canCreateAdminAccounts(adminId: string): Promise<boolean> {
    if (!configuration.adminEmail) return false;
    return !!await this.prisma.adminAccount.findFirst({where:{id:adminId,email:configuration.adminEmail,role:"ADMIN",isActive:true},select:{id:true}});
  }

  async createAdminAccount(adminId: string, body: CreateAdminAccountDto) {
    const ownerEmail = configuration.adminEmail;
    if (!ownerEmail || !(await this.canCreateAdminAccounts(adminId))) throw new ForbiddenException({code:"ADMIN_OWNER_REQUIRED",message:"Only the designated account owner can create administrators."});
    if (!["ADMIN","MODERATOR","SUPPORT"].includes(body.role) || body.newPassword.length<16 || body.newPassword.length>256 || body.newPassword!==body.confirmPassword || body.currentPassword===body.newPassword) throw new BadRequestException({code:"ADMIN_CREATE_POLICY",message:"Choose a valid role and matching distinct new password of 16-256 characters."});
    const email=body.email.trim().toLowerCase(), displayName=body.displayName.trim();
    if (!displayName || email===ownerEmail) throw new BadRequestException({code:"ADMIN_CREATE_POLICY",message:"Choose a new email and display name."});
    this.beginAttempt(adminId);
    const actor=await this.prisma.adminAccount.findFirst({where:{id:adminId,email:ownerEmail,role:"ADMIN",isActive:true},select:{passwordHash:true,passwordSalt:true}});
    if (!actor || !(await verifyPassword(body.currentPassword,actor.passwordHash,actor.passwordSalt))) throw new BadRequestException({code:"ADMIN_CURRENT_PASSWORD_INVALID",message:"The current password was not accepted."});
    const credentials=await hashPassword(body.newPassword);
    try {
      const result=await this.prisma.$transaction(async tx=>{
        const current=await tx.adminAccount.findFirst({where:{id:adminId,email:ownerEmail,role:"ADMIN",isActive:true,passwordHash:actor.passwordHash,passwordSalt:actor.passwordSalt},select:{id:true}});
        if(!current) throw new ConflictException({code:"ADMIN_OWNER_CHANGED",message:"Owner credentials changed. Sign in again."});
        const created=await tx.adminAccount.create({data:{email,displayName,role:body.role,passwordHash:credentials.hash,passwordSalt:credentials.salt},select:{id:true,email:true,displayName:true,role:true}});
        await tx.adminAuditLog.create({data:{adminId,action:"ADMIN_ACCOUNT_CREATED",targetType:"AdminAccount",targetId:created.id,metadata:{role:created.role}}});
        return created;
      },{isolationLevel:"Serializable"});
      this.failedAttempts.delete(adminId);
      return result;
    } catch(error) {
      if(typeof error==="object" && error!==null && "code" in error && (error.code==="P2002" || error.code==="P2034")) throw new ConflictException({code:"ADMIN_CREATE_CONFLICT",message:"That email is registered or another request conflicted. Refresh before retrying."});
      throw error;
    }
  }

  private beginAttempt(adminId: string): void {
    const now = Date.now();
    let state = this.failedAttempts.get(adminId);
    if (state?.blockedUntil && now < state.blockedUntil) {
      throw new HttpException({ code: "ADMIN_PASSWORD_CHANGE_THROTTLED", message: "Too many incorrect current-password attempts. Wait before trying again." }, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!state || now - state.startedAt >= WINDOW_MS || (state.blockedUntil > 0 && now >= state.blockedUntil)) {
      state = { startedAt: now, count: 0, blockedUntil: 0 };
    }
    if (state.count >= MAX_FAILURES) {
      state.blockedUntil = now + WINDOW_MS;
      this.failedAttempts.set(adminId, state);
      throw new HttpException({ code: "ADMIN_PASSWORD_CHANGE_THROTTLED", message: "Too many incorrect current-password attempts. Wait before trying again." }, HttpStatus.TOO_MANY_REQUESTS);
    }
    state.count += 1;
    this.failedAttempts.set(adminId, state);
  }
}
