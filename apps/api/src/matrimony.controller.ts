import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { SaveMatrimonyProfileDto, SendMatrimonyInterestDto, RespondMatrimonyInterestDto, StartMatrimonyIntroductionCallDto } from "./matrimony.dto.js";
import { MatrimonyService } from "./matrimony.service.js";
import { CallsService } from "./calls.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { MatrimonyEnabledGuard } from "./matrimony-enabled.guard.js";

@Controller("matrimony")
@UseGuards(UserAuthGuard, MatrimonyEnabledGuard)
export class MatrimonyController {
  constructor(private readonly matrimony: MatrimonyService, private readonly calls: CallsService) {}

  @Get("profile")
  async profile(@CurrentUser() user: UserClaims) {
    return data(await this.matrimony.profile(user.sub));
  }

  @Get("verification")
  async verificationStatus(@CurrentUser() user: UserClaims) {
    return data(await this.matrimony.verificationStatus(user.sub));
  }

  @Post("verification")
  async requestVerificationReview(@CurrentUser() user: UserClaims) {
    return data(await this.matrimony.requestVerificationReview(user.sub));
  }

  @Put("profile")
  async saveProfile(@CurrentUser() user: UserClaims, @Body() body: SaveMatrimonyProfileDto) {
    return data(await this.matrimony.saveProfile(user.sub, body));
  }

  @Get("discover")
  async discover(@CurrentUser() user: UserClaims) {
    return data(await this.matrimony.discover(user.sub));
  }

  @Get("interests")
  async interests(@CurrentUser() user: UserClaims) {
    return data(await this.matrimony.interests(user.sub));
  }

  @Get("shortlist")
  async shortlist(@CurrentUser() user: UserClaims) {
    return data(await this.matrimony.shortlist(user.sub));
  }

  @Post("shortlist/:userId")
  async addToShortlist(@CurrentUser() user: UserClaims, @Param("userId", ParseUUIDPipe) userId: string) {
    return data(await this.matrimony.saveShortlist(user.sub, userId, true));
  }

  @Put("shortlist/:userId")
  async removeFromShortlist(@CurrentUser() user: UserClaims, @Param("userId", ParseUUIDPipe) userId: string) {
    return data(await this.matrimony.saveShortlist(user.sub, userId, false));
  }

  @Post("interests")
  async sendInterest(@CurrentUser() user: UserClaims, @Body() body: SendMatrimonyInterestDto) {
    return data(await this.matrimony.sendInterest(user.sub, body.receiverId, body.message));
  }

  @Post("interests/:id/respond")
  async respond(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: RespondMatrimonyInterestDto) {
    return data(await this.matrimony.respond(user.sub, id, body.status));
  }

  @Post("interests/:id/introduction-call")
  async introductionCall(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: StartMatrimonyIntroductionCallDto) {
    return data(await this.calls.startMatrimonyIntroductionCall(user.sub, id, body.mode));
  }
}
