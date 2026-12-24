import { Controller, ForbiddenException, Get, Header, HttpCode, HttpStatus, Post, Query, UseGuards } from "@nestjs/common";
import { AdminAuthGuard, type AdminClaims } from "./admin-auth.guard.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { data } from "./http.js";
import { PrismaService } from "./prisma.service.js";
import { qaAdAnalyticsEnabled, qaAdReport, registerQaAdFixture } from "./qa-ad-analytics.js";

const forbidden = () => new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Administrator access is required." });

@Controller("admin/advertiser-analytics")
@UseGuards(AdminAuthGuard)
export class QaAdAnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  async report(@CurrentAdmin() admin: AdminClaims, @Query("page") pageInput?: string, @Query("limit") limitInput?: string) {
    if (admin.role !== "ADMIN") throw forbidden();
    const page = Math.min(10_000, Math.max(1, Math.floor(Number(pageInput) || 1)));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(limitInput) || 20)));
    return data(await qaAdReport(this.prisma, page, pageSize));
  }

  @Post("register-internal-qa")
  @Header("Cache-Control", "private, no-store")
  @HttpCode(HttpStatus.OK)
  async register(@CurrentAdmin() admin: AdminClaims) {
    if (admin.role !== "ADMIN") throw forbidden();
    if (!qaAdAnalyticsEnabled()) throw new ForbiddenException({ code: "QA_AD_ANALYTICS_DISABLED", message: "Private ad analytics is disabled." });
    await this.prisma.$transaction(async tx => {
      await registerQaAdFixture(tx);
      await tx.adminAuditLog.create({ data: { adminId: admin.sub, action: "QA_AD_FIXTURE_REGISTERED", targetType: "QaAdCreative", targetId: "INTERNAL_QA_SPIN_VIDEO", metadata: { testOnly: true, billingEnabled: false } } });
    });
    return data({ registered: true, testOnly: true, billingEnabled: false });
  }
}
