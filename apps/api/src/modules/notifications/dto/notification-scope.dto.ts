import {
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';

import {
  NotificationContext,
} from '../../../generated/prisma/client';

export class NotificationScopeDto {
  @IsOptional()
  @IsEnum(NotificationContext)
  context?: NotificationContext;

  @IsOptional()
  @IsUUID()
  contextClubId?: string;
}