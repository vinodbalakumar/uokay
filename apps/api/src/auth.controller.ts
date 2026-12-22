import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthSession, OtpRequestResult, OtpVerifyResult } from "@uokay/contracts";
import type { Request } from "express";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { AuthService } from "./auth.service.js";
import { ConfirmSessionSwitchDto, OtpRequestDto, OtpVerifyDto, RefreshDto } from "./dto.js";
import { data } from "./http.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get("session/switch/capabilities")
  sessionSwitchCapabilities(): { data: { sessionSwitchProtocol: 1 } } {
    return data({ sessionSwitchProtocol: 1 });
  }

  @Post("otp/request")
  @HttpCode(HttpStatus.OK)
  async requestOtp(@Body() body: OtpRequestDto, @Req() request: Request): Promise<{ data: OtpRequestResult }> {
    return data(await this.auth.requestOtp(body, request.ip ?? "unknown"));
  }

  @Post("otp/verify")
  @HttpCode(HttpStatus.OK)
  async verifyOtp(@Body() body: OtpVerifyDto, @Headers("x-uokay-session-switch") capability?: string): Promise<{ data: OtpVerifyResult }> {
    return data(await this.auth.verifyOtp(body, capability === "v1"));
  }

  @Post("session/switch")
  @HttpCode(HttpStatus.OK)
  async confirmSessionSwitch(@Body() body: ConfirmSessionSwitchDto): Promise<{ data: AuthSession }> {
    return data(await this.auth.confirmSessionSwitch(body.confirmationToken));
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() body: RefreshDto): Promise<{ data: AuthSession }> {
    return data(await this.auth.refresh(body.refreshToken));
  }

  @Post("logout")
  @HttpCode(HttpStatus.OK)
  @UseGuards(UserAuthGuard)
  async logout(@CurrentUser() user: UserClaims): Promise<{ data: { revoked: true } }> {
    return data(await this.auth.logout(user.sub, user.sid));
  }
}
