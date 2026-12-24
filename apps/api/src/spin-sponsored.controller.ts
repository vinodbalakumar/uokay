import { Controller, Get, Header, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { PrismaService } from "./prisma.service.js";
import { eligibleQaDemoAccount, qaDemoEnabled } from "./qa-demo-eligibility.js";
import { configuredQaSponsoredBanners } from "./spin-sponsored-policy.js";
import { data } from "./http.js";

@Controller("spin/qa/sponsored-banners")
export class SpinSponsoredController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @UseGuards(UserAuthGuard)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async list(@CurrentUser() user: UserClaims) {
    if (!qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED") || !qaDemoEnabled("QA_SPIN_SPONSORED_BANNERS_ENABLED")) return data([]);
    const account = await this.prisma.user.findUnique({ where: { id: user.sub },
      select: { phoneE164: true, qaTestAccount: true, status: true, acceptedTermsAt: true, acceptedPrivacyAt: true } });
    if (!eligibleQaDemoAccount(account)) return data([]);
    return data(configuredQaSponsoredBanners(process.env.QA_SPIN_SPONSORED_BANNERS_JSON, Date.now()));
  }
}
