import { IsString, Length, Matches } from "class-validator";

export class SendRoomMessageDto {
  @IsString() @Length(1, 1000) @Matches(/\S/)
  body!: string;
}
