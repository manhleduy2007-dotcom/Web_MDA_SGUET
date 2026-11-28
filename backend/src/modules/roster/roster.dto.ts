import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { RoundStatus, Zone } from '../../database/entities';

export class CreateRoundDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(31)
  @IsDateString({}, { each: true })
  dates: string[];

  @IsDateString({}, { message: 'Hạn chót không hợp lệ' })
  deadline: string;

  @IsOptional()
  @IsEnum(Zone)
  zone?: Zone | null;
}

export class UpdateRoundDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(31)
  @IsDateString({}, { each: true })
  dates?: string[];

  @IsOptional()
  @IsDateString()
  deadline?: string;

  @IsOptional()
  @IsEnum(Zone)
  zone?: Zone | null;

  @IsOptional()
  @IsEnum(RoundStatus)
  status?: RoundStatus;
}

export class AvailabilityCellDto {
  @IsDateString()
  date: string;

  @IsString()
  @MaxLength(10)
  slot: string;
}

export class SaveAvailabilityDto {
  @IsArray()
  @ArrayMaxSize(31 * 7)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityCellDto)
  entries: AvailabilityCellDto[];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CreateSwapDto {
  @Type(() => Number)
  @IsInt()
  scheduleId: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  toUserId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CandidatesQueryDto {
  @Type(() => Number)
  @IsInt()
  scheduleId: number;
}
