import { Controller, ForbiddenException, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { AdminAuthGuard, type AdminClaims } from "./admin-auth.guard.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { data } from "./http.js";
import { QaNativePushService } from "./qa-native-push.service.js";

@Controller("admin/qa-push")
@UseGuards(AdminAuthGuard)
export class QaNativePushController {
  constructor(private readonly qaPush: QaNativePushService) {}

  @Post("test")
  @HttpCode(HttpStatus.ACCEPTED)
  async sendTest(@CurrentAdmin() admin: AdminClaims) {
    if (admin.role !== "ADMIN") throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Administrator access is required." });
    return data(await this.qaPush.sendOneShot(admin.sub));
  }
}
