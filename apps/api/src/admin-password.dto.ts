import { IsString, Length } from "class-validator";

export class ChangeAdminPasswordDto {
  @IsString() @Length(1, 256)
  currentPassword!: string;

  @IsString() @Length(16, 256)
  newPassword!: string;

  @IsString() @Length(16, 256)
  confirmPassword!: string;
}
