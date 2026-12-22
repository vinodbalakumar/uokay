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
      const session = await this.prisma.refreshSession.findUnique({
        where: { id: claims.sid },
        select: { id: true, userId: true, revokedAt: true, revokedReason: true, expiresAt: true },
      });
      if (session?.userId === claims.sub && session.revokedReason === "SESSION_SWITCH") {
        throw new UnauthorizedException({ code: "SESSION_REPLACED", message: "Your UOkay account was signed in on another device. You’ve been signed out here." });
      }
      if (!session || session.userId !== claims.sub || session.revokedAt || (session.expiresAt !== null && session.expiresAt <= new Date())) throw new Error("Session is no longer active");
      const staleBefore = new Date(Date.now() - 60_000);
      await this.prisma.user.updateMany({
        where: { id: claims.sub, status: "ACTIVE", OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: staleBefore } }] },
        data: { lastSeenAt: new Date() },
      });
      request.user = { sub: claims.sub, sid: claims.sid, typ: "user" };
      return true;
    } catch (error) {
      const response = error instanceof UnauthorizedException ? error.getResponse() : null;
      if (error instanceof UnauthorizedException && typeof response === "object" && response !== null && "code" in response) throw error;
      throw new UnauthorizedException({ code: "AUTH_INVALID", message: "Your session has expired. Sign in again." });
    }
  }
}

export function readBearerToken(value?: string): string | null {
  const match = value?.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}
