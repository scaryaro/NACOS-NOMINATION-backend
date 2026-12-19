import { ApplicationWindow } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(150) electionTitle?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(20) academicSession?: string;
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsDateString() openingDate?: string | null;
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsDateString() closingDate?: string | null;
  @IsOptional() @IsEnum(ApplicationWindow) applicationStatus?: ApplicationWindow;
  @IsOptional() @IsString() @MaxLength(150) associationName?: string;
  @IsOptional() @IsString() @MaxLength(150) universityName?: string;
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsString() @MaxLength(150) contactEmail?: string | null;
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsString() @MaxLength(50) contactPhone?: string | null;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(40) referencePrefix?: string;
}
