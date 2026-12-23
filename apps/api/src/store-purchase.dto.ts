import { IsEnum, IsString, Length, Matches } from "class-validator";
import { StorePurchaseProvider } from "@prisma/client";

export class ClaimStorePurchaseDto {
  @IsEnum(StorePurchaseProvider)
  provider!: StorePurchaseProvider;

  // Signed provider evidence is opaque and never logged or treated as proof by the controller.
  @IsString() @Length(16, 16_384) @Matches(/^[^\u0000-\u001F\u007F]+$/)
  signedEvidence!: string;
}
