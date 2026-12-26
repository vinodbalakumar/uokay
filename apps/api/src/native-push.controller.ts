import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsString, Length } from "class-validator";
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put, UseGuards } from "@nestjs/common";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { NativePushService } from "./native-push.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

export class RegisterNativePushDeviceDto {
  @IsIn(["FCM", "APNS"])
  provider!: "FCM" | "APNS";

  @IsIn(["DEVELOPMENT", "PRODUCTION"])
  environment!: "DEVELOPMENT" | "PRODUCTION";

  @IsString() @Length(20, 4096)
  token!: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @ArrayUnique() @IsIn(["FAVOURITE_AVAILABLE", "INCOMING_CALL", "SESSION_REPLACED"], { each: true })
  authorizedEvents!: Array<"FAVOURITE_AVAILABLE" | "INCOMING_CALL" | "SESSION_REPLACED">;
}

@Controller("notifications/devices")
@UseGuards(UserAuthGuard)
export class NativePushController {
  constructor(private readonly devices: NativePushService) {}

  @Put(":installationId")
  @HttpCode(HttpStatus.OK)
  async register(
    @CurrentUser() user: UserClaims,
    @Param("installationId", ParseUUIDPipe) installationId: string,
    @Body() body: RegisterNativePushDeviceDto,
  ) {
    return data(await this.devices.register(user.sub, user.sid, installationId, body));
  }

  @Put(":installationId/background-calls/:registrationId")
  @HttpCode(HttpStatus.OK)
  async grantBackgroundCalls(@CurrentUser() user: UserClaims,
    @Param("installationId", ParseUUIDPipe) installationId: string,
    @Param("registrationId", ParseUUIDPipe) registrationId: string) {
    return data(await this.devices.grantBackgroundCall(user.sub, user.sid, installationId, registrationId));
  }

  @Delete(":installationId/background-calls/:registrationId")
  @HttpCode(HttpStatus.OK)
  async revokeBackgroundCalls(@CurrentUser() user: UserClaims,
    @Param("installationId", ParseUUIDPipe) installationId: string,
    @Param("registrationId", ParseUUIDPipe) registrationId: string) {
    return data(await this.devices.revokeBackgroundCall(user.sub, user.sid, installationId, registrationId));
  }

  @Delete(":installationId")
  @HttpCode(HttpStatus.OK)
  async unregister(@CurrentUser() user: UserClaims, @Param("installationId", ParseUUIDPipe) installationId: string) {
    return data(await this.devices.unregister(user.sub, user.sid, installationId));
  }
}
