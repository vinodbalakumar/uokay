import { IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from "class-validator";
import { MatrimonyIntent, UserGender } from "@prisma/client";

export class SaveMatrimonyProfileDto {
  @IsBoolean() enabled!: boolean;
  @IsBoolean() consentToMatrimony!: boolean;
  @IsString() @Length(0, 500) introduction!: string;
  @IsEnum(MatrimonyIntent) intent!: MatrimonyIntent;
  @IsOptional() @IsString() @Length(1, 100) city?: string | null;
  @IsOptional() @IsString() @Length(1, 120) education?: string | null;
  @IsOptional() @IsString() @Length(1, 120) profession?: string | null;
  @IsArray() @IsString({ each: true }) @Length(1, 100, { each: true }) preferredCities!: string[];
  @IsArray() @IsString({ each: true }) @Length(1, 32, { each: true }) preferredLanguages!: string[];
  @IsArray() @IsEnum(UserGender, { each: true }) preferredGenders!: UserGender[];
  @IsInt() @Min(18) @Max(100) minAge!: number;
  @IsInt() @Min(18) @Max(100) maxAge!: number;
}

export class SendMatrimonyInterestDto {
  @IsUUID() receiverId!: string;
  @IsOptional() @IsString() @Length(1, 240) message?: string;
}

export class RespondMatrimonyInterestDto {
  @IsIn(["ACCEPTED", "DECLINED"])
  status!: "ACCEPTED" | "DECLINED";
}

export class StartMatrimonyIntroductionCallDto {
  @IsIn(["AUDIO", "VIDEO"])
  mode!: "AUDIO" | "VIDEO";
}

export class ReviewMatrimonyVerificationDto {
  @IsIn(["REVIEWED", "DECLINED"])
  status!: "REVIEWED" | "DECLINED";
  @IsIn(["REVIEWED_LOCAL_PROFILE", "NOT_ELIGIBLE"])
  note!: "REVIEWED_LOCAL_PROFILE" | "NOT_ELIGIBLE";
}
