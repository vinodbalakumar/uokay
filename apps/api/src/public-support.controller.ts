import { Body, Controller, HttpCode, HttpStatus, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { CreateContactInquiryDto, CreateDeletionRequestDto } from "./dto.js";
import { data } from "./http.js";
import { PublicSupportService } from "./public-support.service.js";

@Controller("public")
export class PublicSupportController {
  constructor(private readonly support: PublicSupportService) {}

  @Post("contact-inquiries")
  @HttpCode(HttpStatus.ACCEPTED)
  async contact(@Body() body: CreateContactInquiryDto, @Req() request: Request) {
    if (body.website?.trim()) return data({ received: true });
    return data(await this.support.createContact({ name: body.name.trim(), email: body.email.trim(), subject: body.subject.trim(), message: body.message.trim() }, request.ip ?? "unknown"));
  }

  @Post("account-deletion-requests")
  @HttpCode(HttpStatus.ACCEPTED)
  async deletion(@Body() body: CreateDeletionRequestDto, @Req() request: Request) {
    if (body.website?.trim()) return data({ received: true });
    return data(await this.support.createDeletionRequest({
      name: body.name.trim(),
      email: body.email.trim(),
      ...(body.accountPhoneE164 ? { accountPhoneE164: body.accountPhoneE164.trim() } : {}),
      ...(body.message ? { message: body.message.trim() } : {}),
    }, request.ip ?? "unknown"));
  }
}
