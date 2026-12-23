import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthSession, OtpRequestResult, OtpVerifyResult } from "@uokay/contracts";
import type { Request } from "express";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { AuthService } from "./auth.service.js";
import { ConfirmSessionSwitchDto, OtpRequestDto, OtpVerifyDto, RefreshDto } from "./dto.js";
import { data } from "./http.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { IpGeolocationService } from "./ip-geolocation.service.js";
import { trustedClientIp, trustedSingleGeoClientIp } from "./trusted-client-ip.js";
import { configuration } from "./config.js";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly geolocation: IpGeolocationService) {}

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
  async verifyOtp(@Body() body: OtpVerifyDto, @Headers("x-uokay-session-switch") capability: string | undefined, @Req() request: Request): Promise<{ data: OtpVerifyResult }> {
    const result = await this.auth.verifyOtp(body, capability === "v1");
    const clientIp = this.resolveClientIp(request);
    if (!("switchRequired" in result) && clientIp) this.geolocation.detectForLoginProfile(result.user.id, clientIp);
    return data(result);
  }

  @Post("session/switch")
  @HttpCode(HttpStatus.OK)
  async confirmSessionSwitch(@Body() body: ConfirmSessionSwitchDto, @Req() request: Request): Promise<{ data: AuthSession }> {
    const session = await this.auth.confirmSessionSwitch(body.confirmationToken);
    const clientIp = this.resolveClientIp(request);
    if (clientIp) this.geolocation.detectForLoginProfile(session.user.id, clientIp);
    return data(session);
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

  private resolveClientIp(request: Request): string | null {
    if (configuration.geoipSingleTrustedProxy) {
      return trustedSingleGeoClientIp({
        remoteAddress: request.socket.remoteAddress ?? null,
        clientHeader: request.headers["x-uokay-geo-client-ip"] ?? null,
        proxyAuthHeader: request.headers["x-uokay-geo-proxy-auth"] ?? null,
        expectedProxyToken: configuration.geoipProxyToken,
        trustedProxyCidrs: configuration.trustedProxyCidrs,
      });
    }
    return trustedClientIp({
      remoteAddress: request.socket.remoteAddress ?? null,
      forwardedFor: request.headers["x-forwarded-for"] ?? null,
      trustedProxyCidrs: configuration.trustedProxyCidrs,
    });
  }
}
