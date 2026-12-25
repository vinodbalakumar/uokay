import { Body, Controller, Get, Header, HttpCode, HttpException, Param, ParseUUIDPipe, Post, Query, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { PrismaService } from "./prisma.service.js";
import { qaRtcPairAllowed } from "./qa-rtc-pair.js";
import { configuration } from "./config.js";
import { assertP2pSignalAccess, P2pSignalError, P2pSignalMailbox } from "./p2p-signaling.js";
import { data } from "./http.js";

// No configuration override. Do not activate before native transport and privacy gates pass.
const P2P_QA_TRANSPORT_READY = false;
@Controller("calls")
@UseGuards(UserAuthGuard)
export class P2pSignalingController {
  private readonly mailbox = new P2pSignalMailbox();
  constructor(private readonly prisma: PrismaService) {}

  @Post(":id/p2p/signals")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  async send(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    return data(await this.withAuthorizedCall(user.sub, id, (call) => this.mailbox.send(call, user.sub, true, body)));
  }

  @Get(":id/p2p/signals")
  @Header("Cache-Control", "no-store")
  async read(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string, @Query("after") after = "0") {
    return data(await this.withAuthorizedCall(user.sub, id, (call) => this.mailbox.read(call, user.sub, true, /^\d{1,3}$/.test(after) ? Number(after) : -1)));
  }

  private async withAuthorizedCall<T>(userId: string, id: string, work: (call: import("./p2p-signaling.js").P2pCall) => T): Promise<T> {
    if (!P2P_QA_TRANSPORT_READY || configuration.nodeEnv !== "development" || !configuration.livekitQaPairEnabled || configuration.livekitPublicMediaReady) {
      throw new ServiceUnavailableException({ code: "P2P_NOT_READY", message: "Peer-to-peer calls are unavailable." });
    }
    try {
      return await this.prisma.$transaction(async tx => {
        // Serialize the access check and mailbox action with call end/status updates.
        await tx.$queryRaw`SELECT "id" FROM "call_sessions" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const call = await tx.callSession.findUnique({ where: { id }, select: { id: true, initiatorId: true, receiverId: true, provider: true, status: true, startedAt: true, lastActivityAt: true } });
        assertP2pSignalAccess(call, userId, Date.now(), Boolean(call && await qaRtcPairAllowed(tx, call.initiatorId, call.receiverId)));
        const blocked = await tx.userBlock.findFirst({ where: { OR: [{ blockerId: call.initiatorId, blockedId: call.receiverId }, { blockerId: call.receiverId, blockedId: call.initiatorId }] }, select: { id: true } });
        if (blocked) throw new P2pSignalError("NOT_ALLOWED");
        return work(call);
      });
    } catch (error) {
      if (!(error instanceof P2pSignalError)) throw error;
      const status = { INVALID_SIGNAL: 400, NOT_ALLOWED: 403, EXPIRED: 410, CONFLICT: 409, LIMIT: 429 }[error.code];
      throw new HttpException({ code: error.code, message: "Peer-to-peer signaling request could not be completed." }, status);
    }
  }
}
