import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Put, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { SelectedCatalogueIdsDto, UpdateProfileDto, ProfilePreferencesDto } from "./dto.js";
import { data } from "./http.js";
import { ProfileService } from "./profile.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { AccountPrivacyService } from "./account-privacy.service.js";

@Controller()
@UseGuards(UserAuthGuard)
export class ProfileController {
  constructor(private readonly profiles: ProfileService, private readonly privacy: AccountPrivacyService) {}

  @Get(["me", "profile/me"])
  async get(@CurrentUser() user: UserClaims) {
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
}
