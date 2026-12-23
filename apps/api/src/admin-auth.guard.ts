import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AdminRole } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import { readBearerToken } from "./user-auth.guard.js";
import { equalHex, hashOpaqueToken } from "./security.js";

export interface AdminClaims {
  sub: string;
  typ: "admin";
  role: AdminRole;
  cv?: string;
}

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; admin?: AdminClaims }>();
    const token = readBearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException({ code: "ADMIN_AUTH_REQUIRED", message: "Admin sign-in is required." });
    try {
      const claims = await this.jwt.verifyAsync<AdminClaims>(token);
      if (claims.typ !== "admin" || !claims.sub || !Object.values(AdminRole).includes(claims.role)) {
        throw new Error("Invalid administrator claims");
      }
      const current = await this.prisma.adminAccount.findFirst({
        where: { id: claims.sub, isActive: true },
        select: { role: true, passwordHash: true },
      });
      const credentialVersion = claims.cv;
      if (!current || current.role !== claims.role || typeof credentialVersion !== "string" || !/^[a-f\d]{64}$/i.test(credentialVersion) ||
        !equalHex(credentialVersion, hashOpaqueToken(`admin-credential:${current.passwordHash}`))) {
        throw new Error("Administrator account has been disabled or its credentials have changed");
      }
      request.admin = claims;
      return true;
    } catch {
      throw new UnauthorizedException({ code: "ADMIN_AUTH_INVALID", message: "Admin session is invalid or expired." });
    }
  }
}
