import { Type } from 'class-transformer';

import {
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

import {
  EventApprovalStatus,
} from '../../../generated/prisma/client';

export class EventApprovalQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}

export class EventApprovalHistoryQueryDto
  extends EventApprovalQueryDto {
  @IsOptional()
  @IsEnum(EventApprovalStatus)
  status?: EventApprovalStatus;
}