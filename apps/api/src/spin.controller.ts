import { Body, Controller, ForbiddenException, Get, Header, HttpCode, HttpStatus, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { SpinStatus } from "@uokay/contracts";
import type { Request } from "express";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { CancelSpinAdDto, ClaimSpinDto, QaSpinCartDto, QaSpinClaimDto, SpinHistoryQueryDto, StartSpinAdDto } from "./spin.dto.js";
import { SpinService } from "./spin.service.js";
import { hasQaAdPlayback, verifyAdMobCallback } from "./spin-admob-ssv.js";

@Controller("spin")
export class SpinController {
  constructor(private readonly spin: SpinService) {}

  @Get()
  @UseGuards(UserAuthGuard)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async status(@CurrentUser() user: UserClaims): Promise<{ data: SpinStatus }> {
    return data(await this.spin.status(user.sub));
  }

  @Get("history")
  @UseGuards(UserAuthGuard)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async history(@CurrentUser() user: UserClaims, @Query() query: SpinHistoryQueryDto) {
    return data(await this.spin.history(user.sub, query.page ?? 1, query.limit ?? 20));
  }

  @Post("claim")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async claim(@CurrentUser() user: UserClaims, @Body() body: ClaimSpinDto): Promise<{ data: SpinStatus }> {
    return data(await this.spin.claim(user.sub, body.idempotencyKey, body.source));
  }

  @Get("qa")
  @UseGuards(UserAuthGuard)
  @Header("Cache-Control", "private, no-store")
  async qaStatus(@CurrentUser() user: UserClaims) { return data(await this.spin.qaStatus(user.sub)); }

  @Post("qa/ad-complete")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store")
  async qaAdComplete(@CurrentUser() user: UserClaims, @Body() body: CancelSpinAdDto) { return data(await this.spin.completeQaAd(user.sub,body.attemptId)); }

  @Post("qa/cart")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store")
  async qaCart(@CurrentUser() user: UserClaims,@Body() body: QaSpinCartDto) { return data(await this.spin.qaCart(user.sub,body.packageId,body.idempotencyKey)); }

  @Post("qa/claim")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store")
  async qaClaim(@CurrentUser() user: UserClaims,@Body() body: QaSpinClaimDto) { return data(await this.spin.claimQaSpin(user.sub,body.idempotencyKey)); }

  @Post("ad/start")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  async startAd(@CurrentUser() user: UserClaims, @Body() body: StartSpinAdDto) {
    return data(await this.spin.startRewardedAd(user.sub, body.platform, body.idempotencyKey));
  }

  @Post("ad/cancel")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  async cancelAd(@CurrentUser() user: UserClaims, @Body() body: CancelSpinAdDto) {
    await this.spin.cancelRewardedAd(user.sub, body.attemptId);
    return data({ cancelled: true });
  }

  // Public callback authenticated by Google's ECDSA signature, not by the
  // caller's user token. Disable it unless an operator explicitly enables test ads.
  @Get("ad/admob-ssv")
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  async verifiedAd(@Req() request: Request) {
    if (!hasQaAdPlayback()) throw new ForbiddenException({ code: "SPIN_AD_UNAVAILABLE", message: "Test rewarded ads are unavailable." });
    const receipt = await verifyAdMobCallback(request.originalUrl).catch(() => {
      throw new ForbiddenException({ code: "SPIN_AD_VERIFICATION_FAILED", message: "Ad verification failed." });
    });
    await this.spin.acceptVerifiedAd(receipt);
    return { accepted: true };
  }
}
