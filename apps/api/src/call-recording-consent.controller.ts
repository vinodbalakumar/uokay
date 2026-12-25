import { Body, ConflictException, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { GrantCallRecordingConsentDto, GrantQaCallRecordingDto } from "./dto.js";
import { data } from "./http.js";
import { CallRecordingConsentService } from "./call-recording-consent.service.js";
import { QA_AUDIO_RECORDING_RUNTIME_READY } from "./qa-audio-egress.js";
import { PrismaService } from "./prisma.service.js";
import { affirmQaCallRecording, withdrawQaCallRecording } from "./qa-recording-affirmation-store.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("me/call-recording-consent")
@UseGuards(UserAuthGuard)
export class CallRecordingConsentController {
  constructor(private readonly consent: CallRecordingConsentService) {}

  @Get()
  async get(@CurrentUser() user: UserClaims) {
    return data(await this.consent.getConsent(user.sub));
  }

  @Put()
  async grant(@CurrentUser() user: UserClaims, @Body() body: GrantCallRecordingConsentDto) {
    return data(await this.consent.grantConsent(user.sub, body.version, body.purpose));
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  async revoke(@CurrentUser() user: UserClaims) {
    return data(await this.consent.revokeConsent(user.sub));
  }
}

@Controller("calls")
@UseGuards(UserAuthGuard)
export class CallRecordingReadinessController {
  constructor(private readonly consent: CallRecordingConsentService, private readonly prisma: PrismaService) {}

  @Put(":id/recording-affirmation")
  @Header("Cache-Control", "no-store")
  async affirm(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: GrantQaCallRecordingDto) {
    if (!QA_AUDIO_RECORDING_RUNTIME_READY) throw new ConflictException({code:"QA_RECORDING_UNAVAILABLE",message:"Recording is not available."});
    if (body?.accepted !== true || body.indicatorAcknowledged !== true) throw new ConflictException({code:"QA_RECORDING_CONSENT_REQUIRED",message:"Explicit consent is required."});
    await this.prisma.$transaction(tx => affirmQaCallRecording(tx, user, id, body));
    return data({ affirmationStored: true });
  }

  @Delete(":id/recording-affirmation")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  async withdraw(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    // Withdrawal does not rely on the ON gate. An existing recorder must be stopped even if the gate changes.
    await this.prisma.$transaction(tx => withdrawQaCallRecording(tx, user, id));
    return data({ withdrawalStored: true, stopConfirmed: false });
  }

  @Get(":id/recording-readiness")
  @Header("Cache-Control", "no-store")
  async readiness(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    const readiness = await this.consent.readinessForCall(user.sub, id);
    // Additive contract: older callers still see exactly the existing readiness fields.
    // No offer or active indicator until the end-to-end worker and both-client proof exist.
    return data({ ...readiness, qaRecording: {
      ready: QA_AUDIO_RECORDING_RUNTIME_READY,
      canOffer: false,
      state: "OFF",
      canWithdraw: false,
    } });
  }
}
