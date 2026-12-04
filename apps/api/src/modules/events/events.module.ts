import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { ClubsModule } from '../clubs/clubs.module';

import { EventsController } from './events.controller';

import { EventsService } from './events.service';
import { JwtModule } from '@nestjs/jwt';
import {
  EventManagementController,
} from './event-management.controller';

import {
  EventManagementService,
} from './event-management.service';

import {
  ClubEventManagementController,
} from './club-event-management.controller';

import {
  EventImagesController,
} from './event-images.controller';

import {
  EventEligibilityService,
} from './event-eligibility.service';

@Module({
imports: [
  AuthModule,
  ClubsModule,
  JwtModule.register({}),
],
controllers: [
  EventsController,
  EventManagementController,
  ClubEventManagementController,
  EventImagesController,
],

  providers: [
    EventsService,
    EventManagementService,
    EventEligibilityService,
  ],
})
export class EventsModule {}