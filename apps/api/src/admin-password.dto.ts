import { IsEmail, IsIn, IsString, Length } from "class-validator";

export class ChangeAdminPasswordDto {
  @IsString() @Length(1, 256)
  currentPassword!: string;

  @IsString() @Length(16, 256)
  newPassword!: string;

  @IsString() @Length(16, 256)
  confirmPassword!: string;
}

export class CreateAdminAccountDto {
 @IsEmail() @Length(3,254) email!: string;
 @IsString() @Length(2,100) displayName!: string;
 @IsIn(["ADMIN","MODERATOR","SUPPORT"]) role!: "ADMIN"|"MODERATOR"|"SUPPORT";
 @IsString() @Length(1,256) currentPassword!: string;
 @IsString() @Length(16,256) newPassword!: string;
 @IsString() @Length(16,256) confirmPassword!: string;
}
