import { IsString, IsUUID, Length, Matches } from "class-validator";

export class SendRoomGiftDto {
  @IsUUID() recipientId!: string;

  @IsString() @Length(2, 32) @Matches(/^[a-z0-9_-]+$/i)
  giftCode!: string;

  @IsString() @Length(8, 80) @Matches(/^[a-zA-Z0-9._:-]+$/)
  idempotencyKey!: string;
}

export class QaCoinPurchaseDto {
  @IsString() @Length(2, 32) @Matches(/^[a-z0-9_-]+$/)
  packageId!: string;

  @IsString() @Length(8, 80) @Matches(/^[a-zA-Z0-9._:-]+$/)
  idempotencyKey!: string;
}
