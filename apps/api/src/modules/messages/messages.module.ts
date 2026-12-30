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
  ],

 providers: [
  MessagesService,
  MessagesRateLimitGuard,
  StaffMessagingService,
  StaffMessagingAuthorizationService,
  StaffMessagingRecipientsService,
],

  exports: [
    MessagesService,
  ],
})
export class MessagesModule {}