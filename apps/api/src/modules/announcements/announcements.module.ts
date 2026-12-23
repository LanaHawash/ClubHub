import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthModule } from '../auth/auth.module';

import {
  AnnouncementsController,
  AnnouncementsManagementController,
} from './announcements.controller';

import { AnnouncementsService } from './announcements.service';
import { AnnouncementAudienceService } from './announcement-audience.service';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard';

@Module({
  imports: [
    AuthModule,
    JwtModule.register({}),
  ],

  controllers: [
    AnnouncementsController,
    AnnouncementsManagementController,
  ],

  providers: [
    AnnouncementsService,
    AnnouncementAudienceService,
    OptionalJwtAuthGuard,
  ],
})
export class AnnouncementsModule {}