import { Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, UseGuards } from "@nestjs/common";
import { CurrentUser,type UserClaims } from "./current-user.decorator.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { data } from "./http.js";
import { CelebrityPhotoService } from "./celebrity-photo.service.js";
@Controller("creators/:id/photos")
@UseGuards(UserAuthGuard)
export class CelebrityPhotoReadinessController{
  constructor(private readonly photos:CelebrityPhotoService){}
  @Get()
  @Header("Cache-Control","private, no-store")
  get(@CurrentUser() user:UserClaims,@Param("id",new ParseUUIDPipe()) creatorId:string){return data(this.photos.readiness(user,creatorId));}
}
@Controller("me/creator-photos")
@UseGuards(UserAuthGuard)
export class CelebrityPhotoConsentController{
  constructor(private readonly photos:CelebrityPhotoService){}
  @Get()
  @Header("Cache-Control","private, no-store")
  readiness(@CurrentUser() user:UserClaims){return data(this.photos.consent(user));}
  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control","private, no-store")
  async revoke(@CurrentUser() user:UserClaims,@Param("id",new ParseUUIDPipe()) photoId:string){return data(await this.photos.revoke(user,photoId));}
}
