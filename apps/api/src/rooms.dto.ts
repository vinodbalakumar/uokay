import { ROOM_CATEGORIES, type RoomCategory } from "@uokay/contracts";
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches } from "class-validator";

export class ListRoomsQueryDto {
  @IsOptional() @IsString() @Length(2, 32) @Matches(/\S/)
  language?: string;

  @IsOptional() @IsIn(ROOM_CATEGORIES)
  category?: RoomCategory;
}

export class CreateRoomDto {
  @IsString() @Length(3, 100) @Matches(/\S/)
  title!: string;

  @IsString() @Length(2, 32) @Matches(/\S/)
  language!: string;

  @IsOptional() @IsIn(ROOM_CATEGORIES)
  category?: RoomCategory;

  @IsOptional() @IsBoolean()
  adultFlirtConsent?: boolean;
}

export class JoinRoomDto {
  @IsOptional() @IsBoolean()
  adultFlirtConsent?: boolean;
}
