import {
  Type,
} from 'class-transformer';

import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  EventRegistrationStatus,
  EventParticipationType,
} from '../../../generated/prisma/client';

export class EventRegistrationQueryDto {
  @IsOptional()
  @IsEnum(EventRegistrationStatus)
  status?: EventRegistrationStatus;

  @IsOptional()
  @IsEnum(EventParticipationType)
  participationType?: EventParticipationType;

  @IsOptional()
  @IsIn([
    'upcoming',

    'past',

    'all',
  ])
  period?:
    | 'upcoming'
    | 'past'
    | 'all';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}


export class EventRosterQueryDto {
  @IsOptional()
  @IsEnum(EventRegistrationStatus)
  status?: EventRegistrationStatus;

  @IsOptional()
  @IsEnum(EventParticipationType)
  participationType?: EventParticipationType;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}


