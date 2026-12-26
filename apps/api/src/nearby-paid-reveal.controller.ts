import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Post, Put, Query, UseGuards } from "@nestjs/common";
import { IsBoolean, IsIn, IsUUID, Matches } from "class-validator";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { parseDiscoveryFilters, parseDiscoveryLimit } from "./discovery-query.js";
import { data } from "./http.js";
import { NEARBY_REVEAL_NOTICE_VERSION } from "./nearby-paid-reveal-policy.js";
import { NearbyPaidRevealService } from "./nearby-paid-reveal.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

class GrantNearbyRevealDto{
  @IsBoolean() accepted!:boolean;
  @IsIn([NEARBY_REVEAL_NOTICE_VERSION]) noticeVersion!:string;
  @IsUUID() privateAssetId!:string;
}
class NearbyRevealDto{
  @Matches(/^[A-Za-z0-9_-]{43}$/) cardId!:string;
}
@Controller("me/nearby-reveal-consent")
@UseGuards(UserAuthGuard)
export class NearbyRevealConsentController{
  constructor(private readonly nearby:NearbyPaidRevealService){}
  @Get()
  @Header("Cache-Control","private, no-store")
  async consent(@CurrentUser() user:UserClaims){return data(await this.nearby.consent(user));}
  @Put()
  @Header("Cache-Control","private, no-store")
  async grant(@CurrentUser() user:UserClaims,@Body() body:GrantNearbyRevealDto){return data(await this.nearby.grant(user,body));}
  @Delete()
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control","private, no-store")
  async revoke(@CurrentUser() user:UserClaims){return data(await this.nearby.revoke(user));}
}
@Controller("discovery/nearby-paid-preview")
@UseGuards(UserAuthGuard)
export class NearbyPaidPreviewController{
  constructor(private readonly nearby:NearbyPaidRevealService){}
  @Get()
  @Header("Cache-Control","private, no-store")
  async cards(@CurrentUser() user:UserClaims,@Query("limit") limit?:string,@Query("languages") languages?:string|string[],@Query("topics") topics?:string|string[]){
    return data(await this.nearby.list(user,parseDiscoveryLimit(limit),parseDiscoveryFilters({languages,topics})));
  }
  // Opaque handle in body, not URL. No purchase, no media delivery, no entitlement issuance.
  @Post("reveal")
  @Header("Cache-Control","private, no-store")
  async reveal(@CurrentUser() user:UserClaims,@Body() body:NearbyRevealDto){return data(await this.nearby.reveal(user,body.cardId));}
}
