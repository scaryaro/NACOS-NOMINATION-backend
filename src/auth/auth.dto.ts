import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @MinLength(1) @MaxLength(128) password: string;
}
export class UpdateProfileDto {
  @IsString() @MinLength(2) @MaxLength(100) fullName: string;
}
export class ChangePasswordDto {
  @IsString() currentPassword: string;
  @IsString() @MinLength(10, { message: 'New password must be at least 10 characters.' }) @MaxLength(128) newPassword: string;
}
