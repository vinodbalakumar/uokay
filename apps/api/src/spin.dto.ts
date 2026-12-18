import { IsInt, IsOptional, IsString, Length, Matches, Max, Min } from "class-validator";

export class ClaimSpinDto {
  @IsString()
  @Length(16, 80)
  @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;
}

export class SpinHistoryQueryDto {
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000)
  page?: number;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  limit?: number;
}
