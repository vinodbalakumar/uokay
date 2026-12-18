import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from "class-validator";
import { AdminListQueryDto } from "./dto.js";

export class SpinRewardOptionAdminDto {
  @IsOptional() @IsUUID()
  id?: string;

  @IsInt() @Min(0) @Max(2_000_000_000)
  credits!: number;

  @IsInt() @Min(1) @Max(10_000)
  weightBasisPoints!: number;

  @IsOptional() @IsString() @Length(1, 60) @Matches(/\S/)
  displayName?: string;

  @IsOptional() @IsString() @Matches(/^#[0-9A-Fa-f]{6}$/)
  color?: string;

  @IsOptional() @IsInt() @Min(0) @Max(19)
  sortOrder?: number;
}

export class UpdateSpinRewardConfigDto {
  @IsBoolean()
  enabled!: boolean;

  @IsInt() @Min(1) @Max(8760)
  cooldownHours!: number;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => SpinRewardOptionAdminDto)
  rewards!: SpinRewardOptionAdminDto[];
}

export class AdminSpinClaimsQueryDto extends AdminListQueryDto {
  @IsOptional() @IsUUID()
  userId?: string;
}
