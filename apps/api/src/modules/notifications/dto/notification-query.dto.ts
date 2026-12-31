import { Type } from 'class-transformer';

import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

import {
  NotificationCategory,
} from '../../../generated/prisma/client';

import {
  NotificationScopeDto,
} from './notification-scope.dto';

export class NotificationQueryDto extends NotificationScopeDto {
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

  @IsOptional()
  @IsIn(['ALL', 'READ', 'UNREAD'])
  state?: 'ALL' | 'READ' | 'UNREAD';

  @IsOptional()
  @IsEnum(NotificationCategory)
  category?: NotificationCategory;
}