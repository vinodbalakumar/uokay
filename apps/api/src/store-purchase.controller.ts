import { Body, Controller, Header, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { ClaimStorePurchaseDto } from "./store-purchase.dto.js";
import { StorePurchaseService } from "./store-purchase.service.js";

/** Server endpoint is deliberately fail-closed until an approved store verifier is installed. */
@Controller("wallet/store-purchases")
@UseGuards(UserAuthGuard)
export class StorePurchaseController {
  constructor(private readonly purchases: StorePurchaseService) {}

  @Post("claim")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate")
  @Header("Pragma", "no-cache")
  async claim(@CurrentUser() user: UserClaims, @Body() body: ClaimStorePurchaseDto) {
    return data(await this.purchases.claim(user.sub, body.provider, body.signedEvidence));
  }
}
