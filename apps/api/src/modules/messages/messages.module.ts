import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';

import { AuthModule } from '../auth/auth.module';
import { ClubsModule } from '../clubs/clubs.module';

import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

import {
  MessagesRateLimitGuard,
} from './messages-rate-limit.guard';

import {
  StaffMessagingController,
} from './staff-messaging.controller';

import {
  StaffMessagingService,
} from './staff-messaging.service';

import {
  StaffMessagingAuthorizationService,
} from './staff-messaging-authorization.service';

import {
  StaffMessagingRecipientsService,
} from './staff-messaging-recipients.service';
import {
  ClubGroupMessagingAuthorizationService,
} from './club-group-messaging-authorization.service';

import {
  ClubGroupMessagingService,
} from './club-group-messaging.service';
import {
  ClubGroupMessagingController,
} from './club-group-messaging.controller';
@Module({
  imports: [
    AuthModule,
    ClubsModule,
    JwtModule.register({}),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 1000,
      },
    ]),
  ],

  controllers: [
    MessagesController,
    StaffMessagingController,
    ClubGroupMessagingController,
  ],

 providers: [
  MessagesService,
  MessagesRateLimitGuard,
  StaffMessagingService,
  StaffMessagingAuthorizationService,
  StaffMessagingRecipientsService,
  ClubGroupMessagingAuthorizationService,
ClubGroupMessagingService,
],

  exports: [
    MessagesService,
  ],
})
export class MessagesModule {}