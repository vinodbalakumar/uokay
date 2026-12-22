import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put, UseGuards } from "@nestjs/common";
import type { FavouritesResponse } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { UpdateFavouriteNotificationPreferenceDto } from "./favourites.dto.js";
import { FavouritesService } from "./favourites.service.js";
import { data } from "./http.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("favourites")
@UseGuards(UserAuthGuard)
export class FavouritesController {
  constructor(private readonly favourites: FavouritesService) {}

  @Get()
  async list(@CurrentUser() user: UserClaims): Promise<{ data: FavouritesResponse }> {
    return data(await this.favourites.list(user.sub));
  }

  @Put("notification-preference")
  async updateNotificationPreference(
    @CurrentUser() user: UserClaims,
    @Body() body: UpdateFavouriteNotificationPreferenceDto,
  ): Promise<{ data: { enabled: boolean } }> {
    return data(await this.favourites.setNotifyWhenOnline(user.sub, body.enabled));
  }

  @Put(":userId")
  @HttpCode(HttpStatus.CREATED)
  async add(@CurrentUser() user: UserClaims, @Param("userId", ParseUUIDPipe) userId: string): Promise<{ data: { userId: string; createdAt: string } }> {
    return data(await this.favourites.add(user.sub, userId));
  }

  @Delete(":userId")
  @HttpCode(HttpStatus.OK)
  async remove(@CurrentUser() user: UserClaims, @Param("userId", ParseUUIDPipe) userId: string): Promise<{ data: { removed: true } }> {
    return data(await this.favourites.remove(user.sub, userId));
  }
}
