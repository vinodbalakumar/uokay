import { Controller, Get, Header, Param, Post, UseGuards } from "@nestjs/common";
import { AdminAuthGuard, type AdminClaims } from "./admin-auth.guard.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { data } from "./http.js";
import { QaOtpAdminService } from "./qa-otp-admin.service.js";

@Controller("admin/qa-otp")
@UseGuards(AdminAuthGuard)
export class QaOtpAdminController {
  constructor(private readonly qaOtp: QaOtpAdminService) {}

  @Get("targets")
  @Header("Cache-Control", "no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  @Header("Expires", "0")
  @Header("Vary", "Authorization")
  async targets(@CurrentAdmin() admin: AdminClaims) {
    return data({ items: await this.qaOtp.listTargets({ id: admin.sub, role: admin.role }) });
  }

  @Post(":suffix/read")
  @Header("Cache-Control", "no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  @Header("Expires", "0")
  @Header("Vary", "Authorization")
  async read(@CurrentAdmin() admin: AdminClaims, @Param("suffix") suffix: string) {
    return data(await this.qaOtp.readActiveChallenge({ id: admin.sub, role: admin.role }, suffix));
  }
}
