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
  ],

  providers: [
    MessagesService,
    MessagesRateLimitGuard,
  ],

  exports: [
    MessagesService,
  ],
})
export class MessagesModule {}