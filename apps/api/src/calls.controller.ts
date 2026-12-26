import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import type { CallFeedback, CallHistoryItem, CallSession, MatchPreferences } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { EnableBackgroundWaitingDto, JoinWaitingCallDto, StartCallDto, SubmitCallFeedbackDto } from "./dto.js";
import { data } from "./http.js";
import { CallsService } from "./calls.service.js";
import { getRandomConnectPricing } from "./call-pricing.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("matches")
@UseGuards(UserAuthGuard)
export class MatchesController {
  constructor(private readonly calls: CallsService) {}

  @Get("pricing")
  async pricing() {
    return data(getRandomConnectPricing());
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async start(@CurrentUser() user: UserClaims, @Body() body: StartCallDto): Promise<{ data: CallSession }> {
    if (body.participantId) {
      if (body.directAudioWaitingProtocol) throw new BadRequestException({ code: "DIRECT_WAITING_PROTOCOL_INVALID", message: "Direct Waiting Room joins cannot target a profile call." });
      return data(await this.calls.startDirectCall(user.sub, body.participantId, body.mode));
    }
    return data(await this.calls.startMatch(user.sub, { ...body, languages: body.languages ?? [], interests: body.interests ?? [] } as MatchPreferences, body.directAudioWaitingProtocol));
  }

  @Get(":id")
  async get(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: CallSession }> {
    return data(await this.calls.get(user.sub, id));
  }

}

@Controller("calls")
@UseGuards(UserAuthGuard)
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  @Get("waiting-room/direct-audio-capability")
  async directAudioWaitingCapability() {
    return data(this.calls.directAudioWaitingCapability());
  }

  @Post("waiting-room")
  async joinWaiting(@CurrentUser() user: UserClaims, @Body() body: JoinWaitingCallDto) {
    return data(await this.calls.joinWaitingRoom(user.sub, body.mode, body.directAudioJoin === true));
  }

  @Post("waiting-room/:id/background")
  @HttpCode(HttpStatus.OK)
  async enableBackgroundWaiting(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: EnableBackgroundWaitingDto) {
    return data(await this.calls.enableBackgroundWaiting(user.sub, user.sid, id, body.installationId, body.registrationId));
  }

  @Patch("waiting-room/:id")
  async renewWaiting(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    return data(await this.calls.renewWaitingRoom(user.sub, id, user.sid));
  }

  @Delete("waiting-room/:id")
  async leaveWaiting(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    return data(await this.calls.leaveWaitingRoom(user.sub, id));
  }

  @Get("current")
  async current(@CurrentUser() user: UserClaims): Promise<{ data: CallSession | null }> {
    return data(await this.calls.current(user.sub));
  }

  @Get(":id")
  async get(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: CallSession }> {
    return data(await this.calls.get(user.sub, id));
  }

  @Get(":id/media-status")
  async mediaStatus(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    return data(await this.calls.mediaStatus(user.sub, id));
  }

  @Get(":id/media-token")
  async mediaToken(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: { serverUrl: string; participantToken: string } }> {
    return data(await this.calls.getMediaToken(user.sub, id));
  }

  @Get()
  async history(
    @CurrentUser() user: UserClaims,
    @Query("page") rawPage?: string,
    @Query("limit") rawLimit?: string,
  ): Promise<{ data: { items: CallHistoryItem[]; page: number; pageSize: number; total: number } }> {
    const page = clampInt(rawPage, 1, 1_000_000, 1);
    const pageSize = clampInt(rawLimit, 1, 100, 20);
    return data(await this.calls.history(user.sub, page, pageSize));
  }

  @Post(":id/accept")
  @HttpCode(HttpStatus.OK)
  async accept(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: CallSession }> {
    return data(await this.calls.accept(user.sub, id, user.sid));
  }

  @Post(":id/end")
  @HttpCode(HttpStatus.OK)
  async end(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: CallSession }> {
    return data(await this.calls.end(user.sub, id));
  }

  @Get(":id/feedback")
  async getFeedback(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: CallFeedback | null }> {
    return data(await this.calls.getFeedback(user.sub, id));
  }

  @Post(":id/feedback")
  @HttpCode(HttpStatus.OK)
  async submitFeedback(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: SubmitCallFeedbackDto): Promise<{ data: CallFeedback }> {
    return data(await this.calls.submitFeedback(user.sub, id, body));
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  async cancel(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: CallSession }> {
    return data(await this.calls.cancel(user.sub, id));
  }

  @Post(":id/decline")
  @HttpCode(HttpStatus.OK)
  async decline(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: CallSession }> {
    return data(await this.calls.decline(user.sub, id));
  }
}

function clampInt(value: string | undefined, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}
