import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "./prisma.service.js";
import type { UserClaims } from "./current-user.decorator.js";

@Injectable()
export class UserAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; user?: UserClaims }>();
    const token = readBearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException({ code: "AUTH_REQUIRED", message: "Sign in to continue." });

    try {
      const claims = await this.jwt.verifyAsync<UserClaims & { exp: number }>(token);
      if (claims.typ !== "user" || !claims.sub || !claims.sid) throw new Error("Invalid token claims");
      const session = await this.prisma.refreshSession.findFirst({
        where: { id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (!session) throw new Error("Session is no longer active");
      const staleBefore = new Date(Date.now() - 60_000);
      await this.prisma.user.updateMany({
        where: { id: claims.sub, status: "ACTIVE", OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: staleBefore } }] },
        data: { lastSeenAt: new Date() },
      });
      request.user = { sub: claims.sub, sid: claims.sid, typ: "user" };
      return true;
    } catch {
      throw new UnauthorizedException({ code: "AUTH_INVALID", message: "Your session has expired. Sign in again." });
    }
  }
}

export function readBearerToken(value?: string): string | null {
  const match = value?.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}
