import { IsBoolean } from "class-validator";

export class UpdateFavouriteNotificationPreferenceDto {
  @IsBoolean()
  enabled!: boolean;
}
