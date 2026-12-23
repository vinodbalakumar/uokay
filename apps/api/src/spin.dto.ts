import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from "class-validator";
import type { SpinClaimSource } from "@uokay/contracts";
import type { RewardedAdPlatform } from "./spin-admob-ssv.js";

export class ClaimSpinDto {
  @IsString() @Length(16, 80) @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;

  @IsOptional() @IsIn(["DAILY_FREE", "REWARDED_AD"])
  source?: SpinClaimSource;
}
export class StartSpinAdDto {
  @IsString() @Length(16, 80) @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;
  @IsIn(["android", "ios"])
  platform!: RewardedAdPlatform;
}
export class CancelSpinAdDto {
  @IsUUID("4")
  attemptId!: string;
}

export class SpinHistoryQueryDto {
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000)
  page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100)
  limit?: number;
}

export class QaSpinCartDto {
  @IsString() @Length(16,80) @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;
  @IsString() @Length(2,32) @Matches(/^[a-z0-9_-]+$/)
  packageId!: string;
  @IsIn(["UPI_TEST"])
  paymentMethod!: "UPI_TEST";
}
export class QaSpinClaimDto {
  @IsString() @Length(16,80) @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;
}
