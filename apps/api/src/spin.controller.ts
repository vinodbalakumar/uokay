import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post, Query, UseGuards } from "@nestjs/common";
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
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async status(@CurrentUser() user: UserClaims): Promise<{ data: SpinStatus }> {
    return data(await this.spin.status(user.sub));
  }

  @Get("history")
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async history(@CurrentUser() user: UserClaims, @Query() query: SpinHistoryQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return data(await this.spin.history(user.sub, page, limit));
  }

  @Post("claim")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async claim(@CurrentUser() user: UserClaims, @Body() body: ClaimSpinDto): Promise<{ data: SpinStatus }> {
    return data(await this.spin.claim(user.sub, body.idempotencyKey));
  }
}
