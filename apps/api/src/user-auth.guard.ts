import { CanActivate, ExecutionContext, Injectable, Optional, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "./prisma.service.js";
import type { UserClaims } from "./current-user.decorator.js";
import { NotificationsService } from "./notifications.service.js";
import { setPrivateQaVideoNoCache } from "./private-qa-video-cache.js";

@Injectable()
export class UserAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService, @Optional() private readonly notifications?: NotificationsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<{ headers: Record<string, string | undefined>; user?: UserClaims; path?: string; originalUrl?: string; url?: string }>();
    setPrivateQaVideoNoCache(request.path ?? request.originalUrl ?? request.url ?? "", (name, value) => {
      http.getResponse<{ setHeader(name: string, value: string): void }>().setHeader(name, value);
    });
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
      const now = new Date();
      try { await this.prisma.$transaction(async (tx) => {
        const heartbeat = await tx.$queryRaw<Array<{ wasOffline: boolean }>>`
          WITH candidate AS (
            SELECT "id",
              ("presencePreference" <> 'OFFLINE' AND (
                "lastSeenAt" IS NULL OR "lastSeenAt" <= ${new Date(now.getTime() - 5 * 60_000)} OR "offlineSinceAt" IS NOT NULL
              )) AS "wasOffline"
            FROM "users"
            WHERE "id" = ${claims.sub}::uuid AND "status" = 'ACTIVE'
              AND ("lastSeenAt" IS NULL OR "lastSeenAt" <= ${new Date(now.getTime() - 60_000)} OR "offlineSinceAt" IS NOT NULL)
            FOR UPDATE
          )
          UPDATE "users" AS target
          SET "lastSeenAt" = ${now},
              "offlineSinceAt" = CASE WHEN target."presencePreference" <> 'OFFLINE' THEN NULL ELSE target."offlineSinceAt" END
          FROM candidate
          WHERE target."id" = candidate."id"
          RETURNING candidate."wasOffline"
        `;
        if (heartbeat[0]?.wasOffline && this.notifications) {
          await this.notifications.recordFavouriteAvailableInTransaction(tx, claims.sub, `presence:${now.getTime()}`, now);
        }
      }); } catch { /* The atomic heartbeat/outbox can be retried on the next authenticated request. */ }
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
