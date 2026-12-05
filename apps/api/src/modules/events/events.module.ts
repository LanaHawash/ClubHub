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

import {
  EventApprovalService,
} from './event-approval.service';

import {
  EventApprovalController,
} from './event-approval.controller';

import {
  EventApprovalReadService,
} from './event-approval-read.service';

import {
  EventApprovalReadController,
} from './event-approval-read.controller';

import {
  EventEligibilityController,
} from './event-eligibility.controller';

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
  EventApprovalController,
  EventApprovalReadController,
  EventEligibilityController,
],

  providers: [
    EventsService,
    EventManagementService,
    EventEligibilityService,
    EventApprovalService,
    EventApprovalReadService,
  ],
})
export class EventsModule {}