import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  NotificationScopeDto,
} from '../notifications/dto/notification-scope.dto';
import {
  JwtAuthGuard,
} from '../auth/jwt-auth.guard';

import type {
  AuthenticatedRequest,
} from '../auth/jwt-auth.guard';

import {
  EventNotificationsService,
} from './event-notifications.service';

import {
  EventNotificationQueryDto,
} from './dto/event-notification-query.dto';

@Controller('event-notifications')
@UseGuards(JwtAuthGuard)
export class EventNotificationsController {
  constructor(
    private readonly notifications:
      EventNotificationsService,
  ) {}

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  listOwnNotifications(
    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: EventNotificationQueryDto,
  ) {
    return this.notifications.listOwnNotifications(
      request.user.id,
      query,
    );
  }

 @Patch(':id/read')
@Header('Cache-Control', 'private, no-store')
markOwnNotificationRead(
  @Param('id', ParseUUIDPipe)
  notificationId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  body: unknown,

  @Query()
  scope: NotificationScopeDto,
) {
  if (
    body === null ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 0
  ) {
    throw new BadRequestException(
      'Marking a notification as read requires an empty request body.',
    );
  }

  return this.notifications.markOwnNotificationRead(
    notificationId,
    request.user.id,
    scope,
  );
}
}