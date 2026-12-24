import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthModule } from '../auth/auth.module';
import { ClubsModule } from '../clubs/clubs.module';
import { PaymentsModule } from '../payments/payments.module';

import { EventCoreModule } from './event-core.module';

import { EventsController } from './events.controller';
import { EventsService } from './events.service';

import { EventManagementController } from './event-management.controller';
import { EventManagementService } from './event-management.service';

import { ClubEventManagementController } from './club-event-management.controller';
import { EventImagesController } from './event-images.controller';

import { EventEligibilityService } from './event-eligibility.service';
import { EventEligibilityController } from './event-eligibility.controller';

import { EventApprovalService } from './event-approval.service';
import { EventApprovalController } from './event-approval.controller';

import { EventApprovalReadService } from './event-approval-read.service';
import { EventApprovalReadController } from './event-approval-read.controller';

import { EventRegistrationsService } from './event-registrations.service';
import { EventRegistrationsController } from './event-registrations.controller';

import { EventRosterService } from './event-roster.service';
import { EventRosterController } from './event-roster.controller';

import { EventWithdrawalsService } from './event-withdrawals.service';
import { EventWithdrawalsController } from './event-withdrawals.controller';
import { EventCancellationService } from './event-cancellation.service';

import { EventCancellationSettlementService } from './event-cancellation-settlement.service';
import { EventCancellationController } from './event-cancellation.controller';
import { EventRevisionsService } from './event-revisions.service';
import { EventRevisionsController } from './event-revisions.controller';

import { EventFinanceAccessService } from './event-finance-access.service';
import { EventFinancesService } from './event-finances.service';
import { EventFinancesController } from './event-finances.controller';

import { EventInvitationsService } from './event-invitations.service';
import { EventInvitationsController } from './event-invitations.controller';

import { EventNotificationsService } from './event-notifications.service';
import { EventNotificationsController } from './event-notifications.controller';

import { EventRevisionDecisionsService } from './event-revision-decisions.service';
import { EventRevisionDecisionsController } from './event-revision-decisions.controller';

import { EventAttendanceAccessService } from './event-attendance-access.service';
import { EventAttendanceService } from './event-attendance.service';
import { EventAttendanceController } from './event-attendance.controller';
import { EventAttendanceAttemptsService } from './event-attendance-attempts.service';

import { EventCertificatesService } from './event-certificates.service';

import { EventCertificatesController } from './event-certificates.controller';

import { StudentCertificatesService } from './student-certificates.service';
import {
  StudentEventActivityService,
} from './student-event-activity.service';
import { StudentCertificatesController } from './student-certificates.controller';
import {
  StudentEventActivityController,
} from './student-event-activity.controller';
import {
  CertificatePdfService,
} from './certificate-pdf.service';

import {
  CertificateChromiumRendererService,
} from './certificate-chromium-renderer.service';

import {
  EventCertificateConfigurationService,
} from './event-certificate-configuration.service';

import {
  EventCertificateConfigurationController,
} from './event-certificate-configuration.controller';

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
    EventRevisionDecisionsController,
    EventRosterController,
    EventAttendanceController,
    EventCertificatesController,
    EventCertificateConfigurationController,
    StudentCertificatesController,
    StudentEventActivityController,
    EventWithdrawalsController,
    EventCancellationController,
    EventRevisionsController,
    EventFinancesController,
    EventInvitationsController,
    EventNotificationsController,
  ],

  providers: [
    EventsService,
    EventManagementService,
    EventEligibilityService,
    EventApprovalService,
    EventApprovalReadService,
    EventRegistrationsService,
    EventRosterService,
    EventWithdrawalsService,
    EventCancellationService,
    EventCancellationSettlementService,
    EventRevisionsService,
    EventRevisionDecisionsService,
    EventFinanceAccessService,
    EventAttendanceAccessService,
    EventAttendanceService,
    EventCertificatesService,
    EventCertificateConfigurationService,
    StudentCertificatesService,
    StudentEventActivityService,
    CertificatePdfService,
    CertificateChromiumRendererService,
    EventFinancesService,
    EventInvitationsService,
    EventNotificationsService,
      EventAttendanceAttemptsService,
  ],

  exports: [
    StudentEventActivityService,
    StudentCertificatesService,
  ],
})
export class EventsModule {}