import { Body, Controller, ForbiddenException, Get, Header, HttpCode, HttpStatus, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { QA_SPIN_VIDEO_BYTES, QA_SPIN_VIDEO_CONTENT_TYPE, QA_SPIN_VIDEO_SHA256, type SpinStatus } from "@uokay/contracts";
import type { Request, Response } from "express";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { CancelSpinAdDto, ClaimSpinDto, StartQaVideoDto, QaSpinClaimDto, SpinHistoryQueryDto, StartSpinAdDto } from "./spin.dto.js";
import { SpinService } from "./spin.service.js";
import { hasQaAdPlayback, verifyAdMobCallback } from "./spin-admob-ssv.js";
import { SpinQaVideoService } from "./spin-qa-video.service.js";

@Controller("spin")
export class SpinController {
  constructor(private readonly spin: SpinService, private readonly qaVideo: SpinQaVideoService) {}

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

  @Get("qa/video/metadata")
  @UseGuards(UserAuthGuard)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async qaVideoMetadata(@CurrentUser() user: UserClaims) { return data(await this.qaVideo.metadata(user.sub)); }

  @Post("qa/video/start")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store")
  async qaVideoStart(@CurrentUser() user: UserClaims, @Body() body: StartQaVideoDto) { return data(await this.spin.startQaVideo(user.sub, body?.idempotencyKey)); }

  @Post("qa/video/complete")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store")
  async qaVideoComplete(@CurrentUser() user: UserClaims, @Body() body: CancelSpinAdDto) { return data(await this.spin.completeQaVideo(user.sub, body.attemptId)); }

  @Post("qa/video/cancel")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store")
  async qaVideoCancel(@CurrentUser() user: UserClaims, @Body() body: CancelSpinAdDto) {
    await this.spin.cancelQaVideo(user.sub, body.attemptId);
    return data({ cancelled: true });
  }

  @Get("qa/video/download")
  @UseGuards(UserAuthGuard)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  async qaVideoDownload(@CurrentUser() user: UserClaims, @Req() request: Request, @Res() response: Response): Promise<void> {
    const bytes = await this.qaVideo.download(user.sub, request.query.attemptId);
    response.setHeader("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate");
    response.setHeader("Content-Type", QA_SPIN_VIDEO_CONTENT_TYPE);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("ETag", `"${QA_SPIN_VIDEO_SHA256}"`);
    response.status(200).setHeader("Content-Length", String(bytes.byteLength)).end(bytes);
  }

  @Get("qa/video")
  @UseGuards(UserAuthGuard)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  async qaVideoStream(@CurrentUser() user: UserClaims, @Req() request: Request, @Res() response: Response): Promise<void> {
    const range = typeof request.headers.range === "string" ? request.headers.range : request.headers.range ? "invalid" : undefined;
    const ifRange = typeof request.headers["if-range"] === "string" ? request.headers["if-range"] : undefined;
    const asset = await this.qaVideo.readRange(user.sub, range, ifRange, request.query.attemptId);
    response.setHeader("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate");
    response.setHeader("Accept-Ranges", "bytes");
    response.setHeader("Content-Type", QA_SPIN_VIDEO_CONTENT_TYPE);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("ETag", `"${QA_SPIN_VIDEO_SHA256}"`);
    if (!asset) {
      response.status(416).setHeader("Content-Range", `bytes */${QA_SPIN_VIDEO_BYTES}`).setHeader("Content-Length", "0").end();
      return;
    }
    response.status(asset.isPartial ? 206 : 200);
    response.setHeader("Content-Length", String(asset.bytes.byteLength));
    if (asset.isPartial) response.setHeader("Content-Range", `bytes ${asset.range.start}-${asset.range.end}/${QA_SPIN_VIDEO_BYTES}`);
    response.end(asset.bytes);
  }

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
