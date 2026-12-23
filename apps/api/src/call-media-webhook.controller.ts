import { Controller, Headers, HttpCode, Post, Req } from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request } from "express";
import { data } from "./http.js";
import { CallsService } from "./calls.service.js";

@Controller("webhooks/livekit")
export class CallMediaWebhookController {
  constructor(private readonly calls: CallsService) {}

  @Post("calls")
  @HttpCode(202)
  async callsWebhook(@Req() request: RawBodyRequest<Request>, @Headers("authorization") authorization?: string) {
    return data(await this.calls.handleLiveKitWebhook(request.rawBody?.toString("utf8") ?? "", authorization));
  }
}
