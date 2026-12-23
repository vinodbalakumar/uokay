import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { GrantCallRecordingConsentDto } from "./dto.js";
import { data } from "./http.js";
import { CallRecordingConsentService } from "./call-recording-consent.service.js";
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
  constructor(private readonly consent: CallRecordingConsentService) {}

  @Get(":id/recording-readiness")
  async readiness(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    return data(await this.consent.readinessForCall(user.sub, id));
  }
}
