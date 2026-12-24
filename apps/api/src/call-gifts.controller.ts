import {Body,Controller,Get,Param,Post,UseGuards} from "@nestjs/common";
import {CurrentUser,type UserClaims} from "./current-user.decorator.js";
import {UserAuthGuard} from "./user-auth.guard.js";
import {data} from "./http.js";
import {SendRoomGiftDto} from "./wallet.dto.js";
import {CallGiftsService} from "./call-gifts.service.js";
@Controller("calls")
@UseGuards(UserAuthGuard)
export class CallGiftsController {
  constructor(private readonly gifts:CallGiftsService) {}
  @Get(":id/gifts/catalog")
  async catalog(@CurrentUser() user:UserClaims,@Param("id") id:string){return data(await this.gifts.catalog(user.sub,id));}
  @Get(":id/gifts")
  async history(@CurrentUser() user:UserClaims,@Param("id") id:string){return data(await this.gifts.history(user.sub,id));}
  @Post(":id/gifts")
  async send(@CurrentUser() user:UserClaims,@Param("id") id:string,@Body() body:SendRoomGiftDto){return data(await this.gifts.send(user.sub,id,body.recipientId,body.giftCode,body.idempotencyKey));}
}
