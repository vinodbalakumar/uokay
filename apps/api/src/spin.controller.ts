import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from "@nestjs/common";
import type { SpinStatus } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { ClaimSpinDto, SpinHistoryQueryDto } from "./spin.dto.js";
import { SpinService } from "./spin.service.js";

@Controller("spin")
@UseGuards(UserAuthGuard)
export class SpinController {
  constructor(private readonly spin: SpinService) {}

  @Get()
  async status(@CurrentUser() user: UserClaims): Promise<{ data: SpinStatus }> {
    return data(await this.spin.status(user.sub));
  }

  @Get("history")
  async history(@CurrentUser() user: UserClaims, @Query() query: SpinHistoryQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return data(await this.spin.history(user.sub, page, limit));
  }

  @Post("claim")
  @HttpCode(HttpStatus.OK)
  async claim(@CurrentUser() user: UserClaims, @Body() body: ClaimSpinDto): Promise<{ data: SpinStatus }> {
    return data(await this.spin.claim(user.sub, body.idempotencyKey));
  }
}
