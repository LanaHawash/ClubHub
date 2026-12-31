import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
} from './dto/notification-scope.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import { NotificationQueryDto } from './dto/notification-query.dto';

import { NotificationsService } from './notifications.service';

type NotificationRequest = {
  user: {
    id: string;
  };
};

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
  ) {}

  private assertEmptyBody(body: unknown): void {
    if (
      body !== undefined &&
      (
        body === null ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).length > 0
      )
    ) {
      throw new BadRequestException(
        'This action requires an empty request body.',
      );
    }
  }

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  listOwnNotifications(
    @Req() request: NotificationRequest,
    @Query() query: NotificationQueryDto,
  ) {
    return this.notificationsService.listOwnNotifications(
      request.user.id,
      query,
    );
  }

 @Patch('read-all')
@Header('Cache-Control', 'private, no-store')
markAllOwnNotificationsRead(
  @Req() request: NotificationRequest,
  @Body() body: unknown,
  @Query() scope: NotificationScopeDto,
) {
  this.assertEmptyBody(body);

  return this.notificationsService.markAllOwnNotificationsRead(
    request.user.id,
    scope,
  );
}

 @Patch(':id/read')
@Header('Cache-Control', 'private, no-store')
markOwnNotificationRead(
  @Param('id', ParseUUIDPipe) id: string,
  @Req() request: NotificationRequest,
  @Body() body: unknown,
  @Query() scope: NotificationScopeDto,
) {
  this.assertEmptyBody(body);

  return this.notificationsService.markOwnNotificationRead(
    id,
    request.user.id,
    scope,
  );
}

  @Delete(':id')
@Header('Cache-Control', 'private, no-store')
deleteOwnNotification(
  @Param('id', ParseUUIDPipe) id: string,
  @Req() request: NotificationRequest,
  @Body() body: unknown,
  @Query() scope: NotificationScopeDto,
) {
  this.assertEmptyBody(body);

  return this.notificationsService.deleteOwnNotification(
    id,
    request.user.id,
    scope,
  );
}
}