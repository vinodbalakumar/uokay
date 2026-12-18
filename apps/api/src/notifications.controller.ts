import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import type { NotificationView } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { NotificationsService } from "./notifications.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("notifications")
@UseGuards(UserAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(@CurrentUser() user: UserClaims): Promise<{ data: NotificationView[] }> {
    return data(await this.notifications.list(user.sub));
  }

  @Post("read-all")
  @HttpCode(HttpStatus.OK)
  async markAllRead(@CurrentUser() user: UserClaims): Promise<{ data: { updated: number } }> {
    return data(await this.notifications.markAllRead(user.sub));
  }

  @Post(":id/read")
  @HttpCode(HttpStatus.OK)
  async markRead(
    @CurrentUser() user: UserClaims,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<{ data: NotificationView }> {
    return data(await this.notifications.markRead(user.sub, id));
  }
}
