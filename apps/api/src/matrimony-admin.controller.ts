import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import type { AdminClaims } from "./admin-auth.guard.js";
import { AdminAuthGuard } from "./admin-auth.guard.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { ReviewMatrimonyVerificationDto } from "./matrimony.dto.js";
import { MatrimonyService } from "./matrimony.service.js";
import { data } from "./http.js";
import { MatrimonyEnabledGuard } from "./matrimony-enabled.guard.js";

/** Local review queue only. This controller cannot issue identity verification. */
@Controller("admin/matrimony/verification-requests")
@UseGuards(AdminAuthGuard, MatrimonyEnabledGuard)
export class MatrimonyAdminController {
  constructor(private readonly matrimony: MatrimonyService) {}

  @Get()
  async list(@CurrentAdmin() admin: AdminClaims) {
    return data(await this.matrimony.listVerificationReviews(admin.role));
  }

  @Post(":id/review")
  async review(@CurrentAdmin() admin: AdminClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: ReviewMatrimonyVerificationDto) {
    return data(await this.matrimony.reviewVerificationRequest(admin.sub, admin.role, id, body.status, body.note));
  }
}
