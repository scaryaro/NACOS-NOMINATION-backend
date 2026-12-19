import { ApplicationStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  Equals, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateApplicationDto {
  @Transform(trim) @IsString() @MinLength(3, { message: 'Enter your full name.' }) @MaxLength(150) fullName: string;
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(40) matricNumber: string;
  @Type(() => Number) @IsInt({ message: 'Select your course of study.' }) courseId: number;
  @Type(() => Number) @IsIn([100, 200, 300, 400], { message: 'Select a valid academic level.' }) level: number;
  @Transform(trim) @IsString() @MaxLength(25) phoneNumber: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'CGPA must have at most two decimal places.' })
  @Min(0) @Max(5, { message: 'CGPA cannot be more than 5.00.' }) cgpa: number;
  @Type(() => Number) @IsInt({ message: 'Select a position.' }) positionId: number;
  @Transform(trim) @IsString() @MinLength(20, { message: 'Please explain your interest in at least 20 characters.' }) @MaxLength(2000) reasonForApplying: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(150) previousPosition?: string;
  @IsBoolean() @Equals(true, { message: 'You must accept the declaration to submit.' }) declaration: boolean;
}

export class CheckMatricDto {
  @IsString() @MinLength(3) @MaxLength(40) matricNumber: string;
}

export class TrackApplicationDto {
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(40) matricNumber: string;
}

export class UpdateStatusDto {
  @IsEnum(ApplicationStatus) status: ApplicationStatus;
}

export class ListApplicationsQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() positionId?: number;
  @IsOptional() @Type(() => Number) @IsIn([100, 200, 300, 400]) level?: number;
  @IsOptional() @IsEnum(ApplicationStatus) status?: ApplicationStatus;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(5) minCgpa?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(5) maxCgpa?: number;
  @IsOptional() @IsDateString() dateFrom?: string;
  @IsOptional() @IsDateString() dateTo?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsIn(['asc', 'desc']) order?: 'asc' | 'desc';
}
