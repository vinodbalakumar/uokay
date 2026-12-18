import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { OnboardingDateOfBirthDto, OnboardingProgressDto } from "./dto.js";
import { data } from "./http.js";
import { OnboardingService } from "./onboarding.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("onboarding")
@UseGuards(UserAuthGuard)
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get("status")
  async status(@CurrentUser() user: UserClaims) { return data(await this.onboarding.status(user.sub)); }

  @Put("progress")
  async saveProgress(@CurrentUser() user: UserClaims, @Body() body: OnboardingProgressDto) {
    return data(await this.onboarding.saveProgress(user.sub, body.step));
  }

  @Put("date-of-birth")
  async saveDateOfBirth(@CurrentUser() user: UserClaims, @Body() body: OnboardingDateOfBirthDto) {
    return data(await this.onboarding.saveDateOfBirth(user.sub, body.dateOfBirth));
  }

  @Post("complete")
  @HttpCode(HttpStatus.OK)
  async complete(@CurrentUser() user: UserClaims) { return data(await this.onboarding.complete(user.sub)); }
}
