import { Transform } from 'class-transformer';

import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

import {
  EventCategory,
} from '../../../generated/prisma/client';

function parsePaginationValue(
  value: unknown,
): unknown {
  if (typeof value === 'number') {
    return value;
  }

  if (
    typeof value === 'string' &&
    /^[0-9]+$/.test(value)
  ) {
    return Number(value);
  }

  return value;
}

export class StudentEventActivityQueryDto {
  @IsOptional()
  @Transform(({ value }) =>
    parsePaginationValue(value),
  )
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) =>
    parsePaginationValue(value),
  )
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsEnum(EventCategory)
  category?: EventCategory;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;
}