import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import type { BlockedAccountView, SafetyReport } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { BlockDto, SafetyReportDto } from "./dto.js";
import { data } from "./http.js";
import { SafetyService } from "./safety.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("safety")
@UseGuards(UserAuthGuard)
export class SafetyController {
  constructor(private readonly safety: SafetyService) {}

  @Post("reports")
  @HttpCode(HttpStatus.CREATED)
  async report(@CurrentUser() user: UserClaims, @Body() body: SafetyReportDto): Promise<{ data: { id: string; status: "OPEN"; createdAt: string } }> {
    return data(await this.safety.report(user.sub, body as SafetyReport));
  }

  @Get("blocks")
  async listBlocks(@CurrentUser() user: UserClaims): Promise<{ data: BlockedAccountView[] }> {
    return data(await this.safety.listBlocks(user.sub));
  }

  @Post("blocks/:userId")
  @HttpCode(HttpStatus.OK)
  async block(
    @CurrentUser() user: UserClaims,
    @Param("userId", ParseUUIDPipe) userId: string,
    @Body() body: BlockDto,
  ): Promise<{ data: { blocked: true } }> {
    return data(await this.safety.block(user.sub, userId, body.reason));
  }

  @Delete("blocks/:userId")
  @HttpCode(HttpStatus.OK)
  async unblock(
    @CurrentUser() user: UserClaims,
    @Param("userId", ParseUUIDPipe) userId: string,
  ): Promise<{ data: { unblocked: true } }> {
    return data(await this.safety.unblock(user.sub, userId));
  }
}
