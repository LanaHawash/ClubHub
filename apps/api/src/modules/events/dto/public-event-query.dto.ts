import {
  Type,
} from 'class-transformer';

import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

import {
  EventCategory,
} from '../../../generated/prisma/client';

export class PublicEventQueryDto {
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
  @IsEnum(EventCategory)
  category?: EventCategory;

  @IsOptional()
  @IsUUID()
  clubId?: string;

  @IsOptional()
  @Matches(
    /^\d{4}-\d{2}-\d{2}$/,
  )
  from?: string;

  @IsOptional()
  @Matches(
    /^\d{4}-\d{2}-\d{2}$/,
  )
  to?: string;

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