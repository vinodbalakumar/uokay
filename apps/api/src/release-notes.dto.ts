import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from "class-validator";

const platforms = ["IOS", "ANDROID"] as const;
const channels = ["PUBLIC", "PRIVATE_QA"] as const;
const versionOrBuild = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
// Require a full timestamp and explicit offset; Prisma preserves millisecond precision.
const exactTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

export class PublicReleaseNotesQueryDto {
  @IsIn(platforms) platform!: (typeof platforms)[number];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class AdminReleaseNotesQueryDto {
  @IsOptional() @IsIn(platforms) platform?: (typeof platforms)[number];
  @IsOptional() @IsIn(channels) channel?: (typeof channels)[number];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

function trimLines({ value }: { value: unknown }): unknown {
  return Array.isArray(value) ? value.map(item => typeof item === "string" ? item.trim() : item) : value;
}

export class CreateReleaseNoteDto {
  @IsIn(platforms) platform!: (typeof platforms)[number];
  @Matches(versionOrBuild) appVersion!: string;
  @Matches(versionOrBuild) buildId!: string;
  @IsOptional() @IsIn(channels) channel?: (typeof channels)[number];

  @IsISO8601({ strict: true, strictSeparator: true }) @Matches(exactTimestamp)
  releasedAt!: string;

  @Transform(trimLines) @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(500, { each: true })
  fixes!: string[];

  @Transform(trimLines) @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(500, { each: true })
  improvements!: string[];
}

export class ReleaseNotePublicationDto {
  // Using a transform with implicit conversion would turn strings such as "false" into true.
  // Object design type keeps this a genuine JSON boolean under the global ValidationPipe.
  @IsBoolean() published!: unknown;
}
