import { IsIn, IsString, Length, Matches } from "class-validator";
import type { CallMode } from "@uokay/contracts";

export class StartCreatorLiveRoomDto {
  @IsString() @Length(3, 100) @Matches(/\S/)
  title!: string;

  @IsString() @Length(2, 32) @Matches(/\S/)
  language!: string;

  @IsIn(["AUDIO", "VIDEO"])
  mediaMode!: CallMode;
}
