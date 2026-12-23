import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Put, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { SelectedCatalogueIdsDto, UpdateProfileDto, ProfilePreferencesDto, DeviceLocationEstimateDto } from "./dto.js";
import { data } from "./http.js";
import { ProfileService } from "./profile.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { AccountPrivacyService } from "./account-privacy.service.js";
import { IpGeolocationService } from "./ip-geolocation.service.js";
import { trustedClientIp, trustedSingleGeoClientIp } from "./trusted-client-ip.js";
import { configuration } from "./config.js";

@Controller()
@UseGuards(UserAuthGuard)
export class ProfileController {
  constructor(private readonly profiles: ProfileService, private readonly privacy: AccountPrivacyService, private readonly geolocation: IpGeolocationService) {}

  @Get(["me", "profile/me"])
  async get(@CurrentUser() user: UserClaims, @Req() request: Request) {
    return data(await this.profiles.get(user.sub, this.resolveClientIp(request)));
  }

  @Post("profile/me/location/refresh")
  async refreshLocation(@CurrentUser() user: UserClaims, @Req() request: Request) {
    await this.geolocation.refreshForUser(user.sub, this.resolveClientIp(request));
    return data(await this.profiles.get(user.sub));
  }

  @Post("profile/me/location/detected")
  async saveDetectedLocation(@CurrentUser() user: UserClaims, @Body() body: DeviceLocationEstimateDto) {
    await this.profiles.saveDeviceLocation(user.sub, body);
    return data(await this.profiles.get(user.sub));
  }

  @Post("me/presence/disconnect")
  async disconnectPresence(@CurrentUser() user: UserClaims) {
    return data(await this.profiles.disconnectPresence(user.sub));
  }

  @Patch(["me", "profile/me"])
  async update(@CurrentUser() user: UserClaims, @Body() body: UpdateProfileDto) {
    return data(await this.profiles.update(user.sub, body));
  }

  @Patch("profile/me/preferences")
  async updatePreferences(@CurrentUser() user: UserClaims, @Body() body: ProfilePreferencesDto) {
    return data(await this.profiles.updatePreferences(user.sub, body));
  }

  @Put("profile/me/languages")
  async updateLanguages(@CurrentUser() user: UserClaims, @Body() body: SelectedCatalogueIdsDto) {
    return data(await this.profiles.updateLanguages(user.sub, body.ids));
  }

  @Put("profile/me/interests")
  async updateInterests(@CurrentUser() user: UserClaims, @Body() body: SelectedCatalogueIdsDto) {
    return data(await this.profiles.updateInterests(user.sub, body.ids));
  }

  @Get(["me/export", "profile/me/export"])
  async export(@CurrentUser() user: UserClaims) {
    return data(await this.privacy.exportAccount(user.sub));
  }

  @Delete(["me/account", "profile/me/account"])
  @HttpCode(HttpStatus.OK)
  async deleteAccount(@CurrentUser() user: UserClaims) {
    return data(await this.privacy.deleteAccount(user.sub));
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
