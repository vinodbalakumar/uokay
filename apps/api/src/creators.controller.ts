import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from "@nestjs/common";
import type { CreatorApplicationView, CreatorDiscoveryProfile, CreatorFollowResult, CreatorLiveStartResult } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { CreatorApplicationDto } from "./dto.js";
import { data } from "./http.js";
import { CreatorService } from "./creator.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { parseDiscoveryLimit } from "./discovery-query.js";
import { StartCreatorLiveRoomDto } from "./creator-live.dto.js";

@Controller("creators")
@UseGuards(UserAuthGuard)
export class CreatorsController {
  constructor(private readonly creators: CreatorService) {}

  @Get("application")
  async getApplication(@CurrentUser() user: UserClaims): Promise<{ data: CreatorApplicationView | null }> {
    return data(await this.creators.getApplication(user.sub));
  }

  @Get("discover")
  async discover(
    @CurrentUser() user: UserClaims,
    @Query("limit") limit?: string,
  ): Promise<{ data: CreatorDiscoveryProfile[] }> {
    return data(await this.creators.discover(user.sub, parseDiscoveryLimit(limit)));
  }

  @Post("live")
  async startLive(@CurrentUser() user: UserClaims, @Body() body: StartCreatorLiveRoomDto): Promise<{ data: CreatorLiveStartResult }> {
    return data(await this.creators.startLive(user.sub, body));
  }

  @Post(":id/follow")
  async follow(@CurrentUser() user: UserClaims, @Param("id") creatorId: string): Promise<{ data: CreatorFollowResult }> {
    return data(await this.creators.follow(user.sub, creatorId));
  }

  @Delete(":id/follow")
  @HttpCode(HttpStatus.OK)
  async unfollow(@CurrentUser() user: UserClaims, @Param("id") creatorId: string): Promise<{ data: CreatorFollowResult }> {
    return data(await this.creators.unfollow(user.sub, creatorId));
  }

  @Post("application")
  async submitApplication(@CurrentUser() user: UserClaims, @Body() body: CreatorApplicationDto): Promise<{ data: CreatorApplicationView }> {
    return data(await this.creators.submitApplication(user.sub, body.displayName, body.introduction,body));
  }

  @Delete("application")
  @HttpCode(HttpStatus.OK)
  async withdrawApplication(@CurrentUser() user: UserClaims): Promise<{ data: CreatorApplicationView }> {
    return data(await this.creators.withdrawApplication(user.sub));
  }
}
