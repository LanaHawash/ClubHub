import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthModule } from '../auth/auth.module';

import { ClubsController } from './clubs.controller';
import { ClubsService } from './clubs.service';

import { ClubAdminAssignmentsService } from './club-admin-assignments.service';

import { ClubEligibilityService } from './club-eligibility.service';

import { BoardAppointmentsController } from './board-appointments.controller';
import { BoardAppointmentsService } from './board-appointments.service';

import { PublicClubLeadershipController } from './public-club-leadership.controller';

import { MembershipWindowReconcilerService } from './membership-window-reconciler.service';

import { ClubImagesController } from './club-images.controller';
import {
  BoardNominationsController,
} from './board-nominations.controller';

import {
  BoardNominationsService,
} from './board-nominations.service';
import {
  ClubMembersController,
} from './club-members.controller';

import {
  ClubMembersService,
} from './club-members.service';
import {
  ClubFinancesController,
} from './club-finances.controller';

import {
  ClubFinancesService,
} from './club-finances.service';

import {
  EventCoreModule,
} from '../events/event-core.module';

@Module({
  imports: [
    AuthModule,
    EventCoreModule,
    JwtModule.register({}),
  ],

 controllers: [
  ClubsController,
  BoardAppointmentsController,
  PublicClubLeadershipController,
  ClubImagesController,

  BoardNominationsController,
  ClubMembersController,
  ClubFinancesController,
],

  providers: [
  ClubsService,
  ClubAdminAssignmentsService,
  ClubEligibilityService,
  BoardAppointmentsService,
  MembershipWindowReconcilerService,

  BoardNominationsService,
  ClubMembersService,
  ClubFinancesService,
],

  exports: [
  ClubsService,
  ClubAdminAssignmentsService,
  ClubEligibilityService,
  BoardAppointmentsService,

  BoardNominationsService,
  ClubMembersService,
  ClubFinancesService,
  ClubEligibilityService,
],
})
export class ClubsModule {}