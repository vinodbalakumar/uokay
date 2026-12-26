import { ROOM_CATEGORIES, type RoomCategory } from "@uokay/contracts";
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, Length, Matches } from "class-validator";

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

  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({each:true}) @Length(1,100,{each:true})
  interestIds?: string[];

  @IsOptional() @IsBoolean()
  adultFlirtConsent?: boolean;
}

export class UpdateRoomDto {
  @IsString() @Length(3, 100) @Matches(/\S/)
  title!: string;
  @IsString() @Length(2, 32) @Matches(/\S/)
  language!: string;
  @IsArray() @ArrayMaxSize(5) @IsString({each:true}) @Length(1,100,{each:true})
  interestIds!: string[];
}

export class JoinRoomDto {
  @IsOptional() @IsBoolean()
  adultFlirtConsent?: boolean;
}
