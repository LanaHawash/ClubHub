import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { ClubsModule } from '../clubs/clubs.module';

import { EventsController } from './events.controller';

import {
  EventRosterService,
} from './event-roster.service';

import {
  EventRosterController,
} from './event-roster.controller';

import {
  EventCoreModule,
} from './event-core.module';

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


import {
  EventOrganizerReconcilerService,
} from './event-organizer-reconciler.service';


import {
  EventRegistrationsService,
} from './event-registrations.service';

import {
  EventRegistrationsController,
} from './event-registrations.controller';

import {
  PaymentsModule,
} from '../payments/payments.module';

@Module({
imports: [
  AuthModule,
  ClubsModule,
  PaymentsModule,

  EventCoreModule,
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
  EventRegistrationsController,
  EventRosterController,
],

  providers: [
    EventsService,
    EventManagementService,
    EventEligibilityService,
    EventApprovalService,
    EventApprovalReadService,
    EventOrganizerReconcilerService,
    EventRegistrationsService,
    EventRosterService,
  ],
})
export class EventsModule {}