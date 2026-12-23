import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from "@nestjs/common";
import type { DemoWalletView, RoomGift, VirtualGiftCatalogItem } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { data } from "./http.js";
import { WalletService } from "./wallet.service.js";
import { QaCoinPurchaseDto, SendRoomGiftDto } from "./wallet.dto.js";

@Controller("wallet")
@UseGuards(UserAuthGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  async getWallet(@CurrentUser() user: UserClaims): Promise<{ data: DemoWalletView }> {
    return data(await this.wallet.wallet(user.sub));
  }

  @Post("qa-purchase")
  @HttpCode(HttpStatus.OK)
  async simulateQaPurchase(@CurrentUser() user: UserClaims, @Body() body: QaCoinPurchaseDto): Promise<{ data: DemoWalletView }> {
    return data(await this.wallet.simulateQaPurchase(user.sub, body.packageId, body.idempotencyKey));
  }

  @Post("demo-grant")
  @HttpCode(HttpStatus.OK)
  async grantDemoCredits(@CurrentUser() user: UserClaims): Promise<{ data: DemoWalletView }> {
    return data(await this.wallet.grantDemoCredits(user.sub));
  }
}

@Controller("rooms")
@UseGuards(UserAuthGuard)
export class RoomGiftsController {
  constructor(private readonly wallet: WalletService) {}

  @Get(":id/gifts/catalog")
  async catalog(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: VirtualGiftCatalogItem[] }> {
    return data(await this.wallet.giftCatalog(user.sub, id));
  }

  @Get(":id/gifts")
  async history(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomGift[] }> {
    return data(await this.wallet.roomGifts(user.sub, id));
  }

  @Post(":id/gifts")
  @HttpCode(HttpStatus.CREATED)
  async send(@CurrentUser() user: UserClaims, @Param("id") id: string, @Body() body: SendRoomGiftDto): Promise<{ data: RoomGift }> {
    return data(await this.wallet.sendRoomGift(user.sub, id, body.recipientId, body.giftCode, body.idempotencyKey));
  }
}
