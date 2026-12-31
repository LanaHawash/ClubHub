import {
  Type,
} from 'class-transformer';

import {
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import {
  NotificationScopeDto,
} from '../../notifications/dto/notification-scope.dto';
export class EventNotificationQueryDto extends NotificationScopeDto {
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
  @IsIn([
    'ALL',

    'READ',

    'UNREAD',
  ])
  state?: 'ALL' | 'READ' | 'UNREAD';
}