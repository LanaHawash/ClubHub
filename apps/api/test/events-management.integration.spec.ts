import { getMaterialWithdrawalRecipients } from '../src/shared/events/event-material-withdrawal-recipients';
import { reconcileRevisionPaymentTerms } from '../src/modules/events/event-revision-payment-reconciliation';
import { notifyEventTransition } from '../src/shared/events/event-transition-notifications';
import { revokeRegistrationInvitations } from '../src/shared/events/event-invitation-lifecycle';
import { digestEventInvitationToken } from '../src/shared/events/event-invitation-credentials';
import { digestEventInvitationShortCode, revealEventInvitationCredentials } from '../src/shared/events/event-invitation-protection';
import { MembershipApplicationsService } from '../src/modules/membership-applications/membership-applications.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { EventFinancesService } from '../src/modules/events/event-finances.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import type { AutomaticRefundSimulationService } from '../src/modules/payments/automatic-refund-simulation.service';




import { ConfigService } from '@nestjs/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EventWithdrawalsService } from '../src/modules/events/event-withdrawals.service';
import { EventCancellationService } from '../src/modules/events/event-cancellation.service';
import { EventRevisionsService } from '../src/modules/events/event-revisions.service';
import { EventRefundsService } from '../src/modules/payments/event-refunds.service';
import { EventOnlineRefundsService } from '../src/modules/payments/event-online-refunds.service';
import { EventWithdrawalExpirationService } from '../src/modules/payments/event-withdrawal-expiration.service';
import { assertEventPaymentMatchesQuote } from '../src/shared/events/event-payment-rules';
import { EventWithdrawalRecoveryScheduler } from '../src/modules/payments/event-withdrawal-recovery.scheduler';
import { EventRefundProviderEventsService } from '../src/modules/payments/event-refund-provider-events.service';
import { reconcileEventInvitations } from '../src/shared/events/event-invitation-lifecycle';
import { startEventTestQueryProfile } from './helpers/event-test-query-profile';
import * as eventClock from '../src/shared/events/event-lock';
import { closeTestDatabaseResource, trackTestDatabaseResource } from './helpers/test-database-resource';

import {
  SimulatedPaymentTimeoutService,
} from '../src/modules/payments/simulated-payment-timeout.service';
import {
  AutomaticPaymentSimulationService,
} from '../src/modules/payments/automatic-payment-simulation.service';
import {
  EventPaymentExpirationService,
} from '../src/modules/payments/event-payment-expiration.service';

import {
  EventOnlinePaymentsService,
} from '../src/modules/payments/event-online-payments.service';

import {
  SimulatedPaymentProvider,
} from '../src/modules/payments/providers/simulated-payment.provider';

import {
  PaymentProviderEventsService,
} from '../src/modules/payments/payment-provider-events.service';

import {
  PaymentConfirmationService,
} from '../src/modules/payments/payment-confirmation.service';

import type {
  ProviderPaymentOutcome,
} from '../src/modules/payments/providers/payment-provider.interface';

import {
  EventRosterService,
} from '../src/modules/events/event-roster.service';

import {
  BoardAppointmentsService,
} from '../src/modules/clubs/board-appointments.service';

import {
  ClubEligibilityService,
} from '../src/modules/clubs/club-eligibility.service';
import {
  getEventCapacity,
} from '../src/shared/events/event-capacity';

import {
  EventRegistrationsService,
} from '../src/modules/events/event-registrations.service';

import {
  lockEventWithClubs,
} from '../src/shared/events/event-lock';

import {
  getLocalBoardDate,
} from '../src/shared/membership/board-term';

import {
  randomUUID,
  createHmac,
} from 'node:crypto';

import {
  PrismaService,
} from '../src/shared/prisma/prisma.service';

import {
  ClubsService,
} from '../src/modules/clubs/clubs.service';

import {
  ClubAdminAssignmentsService,
} from '../src/modules/clubs/club-admin-assignments.service';

import {
  EventManagementService,
} from '../src/modules/events/event-management.service';

import {
  EventsService,
} from '../src/modules/events/events.service';

import {
  CreateEventDto,
} from '../src/modules/events/dto/create-event.dto';

import {
  SaveEventDto,
} from '../src/modules/events/dto/save-event.dto';

import {
  EventCategory,
  EventEligibility,
  EventDeliveryMode,
  EventStatus,
} from '../src/generated/prisma/client';
import {
  EventEligibilityService,
} from '../src/modules/events/event-eligibility.service';

import {
  EventApprovalService,
} from '../src/modules/events/event-approval.service';

import {
  EventApprovalReadService,
} from '../src/modules/events/event-approval-read.service';

import {
  EventOrganizerParticipationService,
} from '../src/modules/events/event-organizer-participation.service';

import {
  EventRegistrationLifecycleService,
} from '../src/modules/events/event-registration-lifecycle.service';

import {
  EventPaymentsService,
} from '../src/modules/payments/event-payments.service';

import {
  EventPaymentConfirmationService,
} from '../src/modules/payments/event-payment-confirmation.service';


function createOrganizerParticipationService() {
  return new EventOrganizerParticipationService(
    new EventRegistrationLifecycleService(),
  );
}

describe('Sprint 8B - Event management integration', () => {
  let prisma: PrismaService;

  let clubsService: ClubsService;

  let adminService: ClubAdminAssignmentsService;

  let service: EventManagementService;

  let publicService: EventsService;

  const DAY_MS = 24 * 60 * 60 * 1000;

  function suffix() {
    return randomUUID().slice(0, 12);
  }

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;

    if (!url) {
      throw new Error(
        'DATABASE_URL must be explicitly configured.',
      );
    }

    const target = new URL(url);

    if (
      !['localhost', '127.0.0.1'].includes(
        target.hostname,
      ) ||
      target.port !== '5433' ||
      target.pathname !== '/clubhub_test'
    ) {
      throw new Error(
        'Unsafe database. Sprint 8 integration tests require local clubhub_test.',
      );
    }

    prisma = trackTestDatabaseResource(new PrismaService(), client => client.$disconnect());

    await prisma.$connect();

    clubsService = new ClubsService(prisma);

    adminService =
      new ClubAdminAssignmentsService(prisma);

    service = new EventManagementService(
      prisma,
      adminService,
    );

    publicService = new EventsService(prisma);
  });


  async function createStudent() {
    const id = suffix();

    const faculty = await prisma.faculty.create({
      data: {
        name: `S8 Faculty ${id}`,
      },
    });

    const major = await prisma.major.create({
      data: {
        name: `S8 Major ${id}`,
        facultyId: faculty.id,
      },
    });

    const student =
      await prisma.universityStudent.create({
        data: {
          universityId:
            `S8${id.replace(/-/g, '')}`,

          email:
            `s8-${id}@example.com`,

          fullName: 'Sprint 8 Test Student',

          majorId: major.id,
        },
      });

    const account = await prisma.account.create({
      data: {
        email: student.email,

        passwordHash: 'integration-test-only',

        role: 'STUDENT',

        status: 'ACTIVE',

        universityStudentId: student.id,
      },
    });

    return {
      faculty,
      major,
      student,
      account,
    };
  }

  async function createClub() {
    const id = suffix();

    return clubsService.create({
      name: `Sprint 8 Club ${id}`,

      description:
        'Isolated event management integration fixture.',

      contactEmail:
        `s8-club-${id}@example.com`,

      classification: 'GENERAL',

      labelIds: [],

      newLabels: [],

      boardMembers: [],

      administrators: [],

      membership: {
        firstTimeFee: '30.00',

        renewalFee: '20.00',

        currency: 'ILS',

        registrationMode: 'ALWAYS_OPEN',
      },
    });
  }

  async function createAdmin(
    clubId: string,

    position:
      | 'PRESIDENT'
      | 'SECOND_ADMIN' = 'PRESIDENT',
  ) {
    const student = await createStudent();

    const deanship =
      await prisma.account.create({
        data: {
          email:
            `s8-deanship-${suffix()}@example.com`,

          passwordHash:
            'integration-test-only',

          role: 'DEANSHIP',

          status: 'ACTIVE',
        },
      });

    const now = Date.now();

    const membership =
      await prisma.membership.create({
        data: {
          clubId,

          studentId: student.student.id,

          activatedAt:
            new Date(now - DAY_MS),

          expiresAt:
            new Date(now + 364 * DAY_MS),
        },
      });

    const appointment =
      await prisma.boardAppointment.create({
        data: {
          clubId,

          studentId: student.student.id,

          position:
            position === 'PRESIDENT'
              ? 'President'
              : 'Vice President',

          startDate:
            new Date(now - DAY_MS),

          endDate:
            new Date(now + 180 * DAY_MS),
        },
      });

    const assignment =
      await adminService.assignAdmin(
        clubId,

        {
          boardAppointmentId:
            appointment.id,

          position,
        },

        deanship.id,
      );

    return {
      ...student,

      deanship,

      membership,

      appointment,

      assignment,
    };
  }

  function createDto(
    clubId: string,
  ): CreateEventDto {
    return {
      organizerClubId: clubId,

      title: 'Sprint 8 Engineering Workshop',

      description:
        'An engineering workshop for university students.',

      category: EventCategory.WORKSHOP,

      startsAt:
        new Date(
          Date.now() + 30 * DAY_MS,
        ).toISOString(),

      deliveryMode:
        EventDeliveryMode.IN_PERSON,

      location: 'Engineering Auditorium',

      registrationOpen: true,

      registrationDeadlineAt:
        new Date(
          Date.now() + 29 * DAY_MS,
        ).toISOString(),

      capacity: 50,

      eligibility:
        EventEligibility.ALL_STUDENTS,

      eligibleFacultyIds: [],

      eligibleMajorIds: [],

      isFree: false,

      memberFee: '10.00',

      nonMemberFee: '20.00',

      issuesCertificate: true,
    };
  }

  function saveDto(
    dto: CreateEventDto,

    expectedRevision: number,
  ): SaveEventDto {
    const {
      organizerClubId: _organizerClubId,
      ...content
    } = dto;

    return {
      ...content,

      expectedRevision,
    };
  }

  async function fixture() {
    const club = await createClub();

    const admin = await createAdmin(club.id);

    const dto = createDto(club.id);

    const event = await service.createDraft(
      admin.account.id,
      dto,
    );

    return {
      club,
      admin,
      dto,
      event,
    };
  }

  it('persists a draft with the authenticated creator and exact pricing', async () => {
    const { club, admin, event } =
      await fixture();

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: event.id,
        },
      });

    expect(stored.clubId).toBe(club.id);

    expect(stored.createdByAccountId)
      .toBe(admin.account.id);

    expect(stored.status).toBe('DRAFT');

    expect(stored.revision).toBe(1);

    expect(stored.approvalRound).toBe(0);

    expect(stored.submittedAt).toBeNull();

    expect(stored.publishedAt).toBeNull();

    expect(stored.legacyHistorical).toBe(false);

    expect(stored.currency).toBe('ILS');

    expect(stored.memberFee.toFixed(2))
      .toBe('10.00');

    expect(stored.nonMemberFee.toFixed(2))
      .toBe('20.00');

    expect(event.permissions.canEdit)
      .toBe(true);

    expect(event.permissions.canDelete)
      .toBe(true);
  });

  it('rejects event creation by an ordinary student', async () => {
    const club = await createClub();

    const student = await createStudent();

    const dto = createDto(club.id);

    await expect(
      service.createDraft(
        student.account.id,
        dto,
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(
      await prisma.event.count({
        where: {
          clubId: club.id,
        },
      }),
    ).toBe(0);
  });

  it('allows the second authorized administrator to edit an existing draft', async () => {
    const {
      club,
      admin,
      dto,
      event,
    } = await fixture();

    const secondAdmin =
      await createAdmin(
        club.id,
        'SECOND_ADMIN',
      );

    const updated =
      await service.saveEvent(
        event.id,

        secondAdmin.account.id,

        {
          ...saveDto(dto, 1),

          title: 'Updated Engineering Workshop',
        },
      );

    expect(updated.revision).toBe(2);

    expect(updated.title)
      .toBe('Updated Engineering Workshop');

    expect(updated.createdByAccountId)
      .toBe(admin.account.id);
  });

  it('prevents another club administrator from accessing or modifying a draft', async () => {
    const { event, dto } =
      await fixture();

    const otherClub =
      await createClub();

    const otherAdmin =
      await createAdmin(otherClub.id);

    await expect(
      service.findManagedEvent(
        event.id,
        otherAdmin.account.id,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.saveEvent(
        event.id,

        otherAdmin.account.id,

        {
          ...saveDto(dto, 1),

          title: 'Unauthorized change',
        },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.deleteDraft(
        event.id,

        otherAdmin.account.id,

        1,
      ),
    ).rejects.toThrow(ForbiddenException);

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: event.id,
        },
      });

    expect(stored.title).toBe(dto.title);

    expect(stored.revision).toBe(1);
  });

  it('prevents a revoked administrator from managing their own previously created event', async () => {
    const { club, admin, dto, event } =
      await fixture();

    await adminService.revokeAdmin(
      club.id,

      admin.assignment.id,

      admin.deanship.id,
    );

    await expect(
      service.findManagedEvent(
        event.id,
        admin.account.id,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.saveEvent(
        event.id,

        admin.account.id,

        saveDto(dto, 1),
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(
      await prisma.event.count({
        where: {
          id: event.id,
        },
      }),
    ).toBe(1);
  });

  it('rejects event creation for archived clubs', async () => {
    const { club, admin, dto } =
      await fixture();

    await prisma.club.update({
      where: {
        id: club.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    await expect(
      service.createDraft(
        admin.account.id,
        dto,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(
      await prisma.event.count({
        where: {
          clubId: club.id,
        },
      }),
    ).toBe(1);
  });

  it('persists and updates academic eligibility relationships', async () => {
    const { club, admin, dto } =
      await fixture();

    const event =
      await service.createDraft(
        admin.account.id,

        {
          ...dto,

          organizerClubId: club.id,

          eligibleFacultyIds: [
            admin.faculty.id,
          ],

          eligibleMajorIds: [
            admin.major.id,
          ],
        },
      );

    expect(event.eligibleFacultyIds)
      .toEqual([admin.faculty.id]);

    expect(event.eligibleMajorIds)
      .toEqual([admin.major.id]);

    const updated =
      await service.saveEvent(
        event.id,

        admin.account.id,

        {
          ...saveDto(dto, 1),

          eligibleFacultyIds: [],

          eligibleMajorIds: [],
        },
      );

    expect(updated.revision).toBe(2);

    expect(updated.eligibleFacultyIds)
      .toEqual([]);

    expect(updated.eligibleMajorIds)
      .toEqual([]);

    expect(
      await prisma.eventEligibleFaculty.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(0);

    expect(
      await prisma.eventEligibleMajor.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(0);
  });

  it('rejects nonexistent academic references without creating an event', async () => {
    const { club, admin, dto } =
      await fixture();

    await expect(
      service.createDraft(
        admin.account.id,

        {
          ...dto,

          eligibleFacultyIds: [
            randomUUID(),
          ],
        },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(
      await prisma.event.count({
        where: {
          clubId: club.id,
        },
      }),
    ).toBe(1);
  });

  it('preserves revision and updatedAt on an unchanged save', async () => {
    const { admin, dto, event } =
      await fixture();

    const updated =
      await service.saveEvent(
        event.id,

        admin.account.id,

        {
          ...saveDto(dto, 1),

          memberFee: '10',

          nonMemberFee: '20',
        },
      );

    expect(updated.revision).toBe(1);

    expect(
      new Date(updated.updatedAt).getTime(),
    ).toBe(
      new Date(event.updatedAt).getTime(),
    );
  });

  it('rejects stale saves and stale deletions', async () => {
    const { admin, dto, event } =
      await fixture();

    await service.saveEvent(
      event.id,

      admin.account.id,

      {
        ...saveDto(dto, 1),

        title: 'First saved revision',
      },
    );

    await expect(
      service.saveEvent(
        event.id,

        admin.account.id,

        {
          ...saveDto(dto, 1),

          title: 'Stale overwritten revision',
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'STALE_EVENT_REVISION',
      }),
    });

    await expect(
      service.deleteDraft(
        event.id,

        admin.account.id,

        1,
      ),
    ).rejects.toThrow(ConflictException);

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: event.id,
        },
      });

    expect(stored.revision).toBe(2);

    expect(stored.title)
      .toBe('First saved revision');
  });

  it('allows only one concurrent save using the same revision', async () => {
    const { club, admin, dto, event } =
      await fixture();

    const secondAdmin =
      await createAdmin(
        club.id,
        'SECOND_ADMIN',
      );

    const results =
      await Promise.allSettled([
        service.saveEvent(
          event.id,

          admin.account.id,

          {
            ...saveDto(dto, 1),

            title: 'Concurrent change A',
          },
        ),

        service.saveEvent(
          event.id,

          secondAdmin.account.id,

          {
            ...saveDto(dto, 1),

            title: 'Concurrent change B',
          },
        ),
      ]);

    expect(
      results.filter(
        result =>
          result.status === 'fulfilled',
      ),
    ).toHaveLength(1);

    const rejected = results.find(
      result =>
        result.status === 'rejected',
    );

    expect(rejected).toBeDefined();

    if (rejected?.status === 'rejected') {
      expect(rejected.reason)
        .toMatchObject({
          status: 409,

          response: expect.objectContaining({
            code: 'STALE_EVENT_REVISION',
          }),
        });
    }

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: event.id,
        },
      });

    expect(stored.revision).toBe(2);

    const successful = results.find(
      result =>
        result.status === 'fulfilled',
    );

    if (successful?.status === 'fulfilled') {
      expect(stored.title)
        .toBe(successful.value.title);
    }
  });

  it('does not allow published events to be edited or deleted through draft endpoints', async () => {
    const { admin, dto, event } =
      await fixture();

    // Synthetic lifecycle fixture, not a real approval.
    await prisma.event.update({
      where: {
        id: event.id,
      },

      data: {
        status: EventStatus.PUBLISHED,

        publishedAt: new Date(),
      },
    });

    await expect(
      service.saveEvent(
        event.id,

        admin.account.id,

        saveDto(dto, 1),
      ),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.deleteDraft(
        event.id,

        admin.account.id,

        1,
      ),
    ).rejects.toThrow(ConflictException);

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: event.id,
        },
      });

    expect(stored.status)
      .toBe(EventStatus.PUBLISHED);
  });

  it('preserves previously submitted events even if their current status is DRAFT', async () => {
    const { admin, event } =
      await fixture();

    await prisma.event.update({
      where: {
        id: event.id,
      },

      data: {
        approvalRound: 1,
      },
    });

    await expect(
      service.deleteDraft(
        event.id,

        admin.account.id,

        1,
      ),
    ).rejects.toThrow(ConflictException);

    expect(
      await prisma.event.count({
        where: {
          id: event.id,
        },
      }),
    ).toBe(1);
  });

  it('deletes an eligible draft together with its academic relations', async () => {
    const { admin, dto } =
      await fixture();

    const event =
      await service.createDraft(
        admin.account.id,

        {
          ...dto,

          eligibleFacultyIds: [
            admin.faculty.id,
          ],

          eligibleMajorIds: [
            admin.major.id,
          ],
        },
      );

    await service.deleteDraft(
      event.id,

      admin.account.id,

      1,
    );

    expect(
      await prisma.event.findUnique({
        where: {
          id: event.id,
        },
      }),
    ).toBeNull();

    expect(
      await prisma.eventEligibleFaculty.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(0);

    expect(
      await prisma.eventEligibleMajor.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(0);
  });

  it('returns only the organizer club events in its management list', async () => {
    const first = await fixture();

    const second = await fixture();

    const result =
      await service.findManagedEvents(
        first.club.id,

        first.admin.account.id,

        {
          page: 1,

          limit: 20,
        },
      );

    expect(result.total).toBe(1);

    expect(result.items).toHaveLength(1);

    expect(result.items[0].id)
      .toBe(first.event.id);

    expect(result.items.map(item => item.id))
      .not.toContain(second.event.id);
  });

  it('keeps unpublished drafts invisible to public event endpoints', async () => {
    const { event } =
      await fixture();

    const events =
      await publicService.findAll();

    expect(events.map(item => item.id))
      .not.toContain(event.id);

    await expect(
      publicService.findOne(event.id),
    ).rejects.toThrow(NotFoundException);
  });

  describe('Sprint 8C - Collaboration invitations', () => {
  it('creates a pending invitation and increments the event revision', async () => {
    const { admin, event } =
      await fixture();

    const target =
      await createClub();

    const updated =
      await service.inviteClub(
        event.id,

        admin.account.id,

        {
          clubId: target.id,

          expectedRevision: 1,
        },
      );

    expect(updated.revision).toBe(2);

    expect(updated.collaborators)
      .toHaveLength(1);

    expect(updated.collaborators[0])
      .toMatchObject({
        clubId: target.id,

        status: 'PENDING',

        acceptedRevision: null,

        consentCurrent: false,

        invitedByAccountId:
          admin.account.id,
      });
  });

  it('rejects inviting the primary organizer', async () => {
    const { club, admin, event } =
      await fixture();

    await expect(
      service.inviteClub(
        event.id,

        admin.account.id,

        {
          clubId: club.id,

          expectedRevision: 1,
        },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(
      await prisma.eventClub.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(0);
  });

  it('rejects duplicate collaboration invitations', async () => {
    const { admin, event } =
      await fixture();

    const target =
      await createClub();

    await service.inviteClub(
      event.id,

      admin.account.id,

      {
        clubId: target.id,

        expectedRevision: 1,
      },
    );

    await expect(
      service.inviteClub(
        event.id,

        admin.account.id,

        {
          clubId: target.id,

          expectedRevision: 2,
        },
      ),
    ).rejects.toThrow(ConflictException);

    expect(
      await prisma.eventClub.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(1);
  });

  it('rejects archived collaborating clubs', async () => {
    const { admin, event } =
      await fixture();

    const target =
      await createClub();

    await prisma.club.update({
      where: {
        id: target.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    await expect(
      service.inviteClub(
        event.id,

        admin.account.id,

        {
          clubId: target.id,

          expectedRevision: 1,
        },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(
      await prisma.eventClub.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(0);
  });

  it('prevents unrelated administrators from inviting collaborators', async () => {
    const { event } =
      await fixture();

    const otherClub =
      await createClub();

    const otherAdmin =
      await createAdmin(otherClub.id);

    await expect(
      service.inviteClub(
        event.id,

        otherAdmin.account.id,

        {
          clubId: otherClub.id,

          expectedRevision: 1,
        },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('removes a collaborator and increments the revision', async () => {
    const { admin, event } =
      await fixture();

    const target =
      await createClub();

    await service.inviteClub(
      event.id,

      admin.account.id,

      {
        clubId: target.id,

        expectedRevision: 1,
      },
    );

    const updated =
      await service.removeCollaboratingClub(
        event.id,

        target.id,

        admin.account.id,

        2,
      );

    expect(updated.revision).toBe(3);

    expect(updated.collaborators)
      .toEqual([]);

    expect(
      await prisma.eventClub.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(0);
  });

  it('rejects stale collaboration changes', async () => {
    const { admin, event } =
      await fixture();

    const first =
      await createClub();

    const second =
      await createClub();

    await service.inviteClub(
      event.id,

      admin.account.id,

      {
        clubId: first.id,

        expectedRevision: 1,
      },
    );

    await expect(
      service.inviteClub(
        event.id,

        admin.account.id,

        {
          clubId: second.id,

          expectedRevision: 1,
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'STALE_EVENT_REVISION',
      }),
    });

    expect(
      await prisma.eventClub.count({
        where: {
          eventId: event.id,
        },
      }),
    ).toBe(1);
  });
});
describe('Sprint 8C - Collaboration consent', () => {
  async function collaborationFixture() {
    const organizer = await fixture();

    const target = await createClub();

    const collaboratorAdmin =
      await createAdmin(target.id);

    const invited = await service.inviteClub(
      organizer.event.id,
      organizer.admin.account.id,
      {
        clubId: target.id,
        expectedRevision: 1,
      },
    );

    return {
      ...organizer,
      target,
      collaboratorAdmin,
      invited,
    };
  }

  it('allows an invited club administrator to accept the current proposal', async () => {
    const f = await collaborationFixture();

    const result = await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'ACCEPTED',
    );

    expect(result.revision).toBe(2);

    expect(result.collaborators[0])
      .toMatchObject({
        clubId: f.target.id,
        status: 'ACCEPTED',
        acceptedRevision: 2,
        consentCurrent: true,
        respondedByAccountId:
          f.collaboratorAdmin.account.id,
      });

    expect(result.collaborators[0].respondedAt)
      .not.toBeNull();

    expect(result.permissions.canEdit)
      .toBe(false);

    expect(result.permissions.canDelete)
      .toBe(false);
  });

  it('allows declining an invitation with an explanatory note', async () => {
    const f = await collaborationFixture();

    const result = await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'DECLINED',
      '  Scheduling conflict  ',
    );

    expect(result.revision).toBe(2);

    expect(result.collaborators[0])
      .toMatchObject({
        status: 'DECLINED',
        acceptedRevision: null,
        consentCurrent: false,
        responseNote: 'Scheduling conflict',
      });
  });

  it('prevents the organizer from accepting on behalf of the invited club', async () => {
    const f = await collaborationFixture();

    await expect(
      service.respondToInvitation(
        f.event.id,
        f.target.id,
        f.admin.account.id,
        2,
        'ACCEPTED',
      ),
    ).rejects.toThrow(ForbiddenException);

    const invitation =
      await prisma.eventClub.findFirstOrThrow({
        where: {
          eventId: f.event.id,
          clubId: f.target.id,
        },
      });

    expect(invitation.status).toBe('PENDING');
  });

  it('prevents an ordinary student from responding to an invitation', async () => {
    const f = await collaborationFixture();

    const student = await createStudent();

    await expect(
      service.respondToInvitation(
        f.event.id,
        f.target.id,
        student.account.id,
        2,
        'ACCEPTED',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents a revoked collaborator administrator from accepting', async () => {
    const f = await collaborationFixture();

    await adminService.revokeAdmin(
      f.target.id,
      f.collaboratorAdmin.assignment.id,
      f.collaboratorAdmin.deanship.id,
    );

    await expect(
      service.respondToInvitation(
        f.event.id,
        f.target.id,
        f.collaboratorAdmin.account.id,
        2,
        'ACCEPTED',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects acceptance of an outdated event revision', async () => {
    const f = await collaborationFixture();

    await service.saveEvent(
      f.event.id,
      f.admin.account.id,
      {
        ...saveDto(f.dto, 2),
        title: 'Revised event proposal',
      },
    );

    await expect(
      service.respondToInvitation(
        f.event.id,
        f.target.id,
        f.collaboratorAdmin.account.id,
        2,
        'ACCEPTED',
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'STALE_EVENT_REVISION',
      }),
    });

    const invitation =
      await prisma.eventClub.findFirstOrThrow({
        where: {
          eventId: f.event.id,
          clubId: f.target.id,
        },
      });

    expect(invitation.status).toBe('PENDING');
  });

  it('preserves the original acceptance actor and time on repeated acceptance', async () => {
    const f = await collaborationFixture();

    const first = await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'ACCEPTED',
    );

    const secondAdmin = await createAdmin(
      f.target.id,
      'SECOND_ADMIN',
    );

    const repeated = await service.respondToInvitation(
      f.event.id,
      f.target.id,
      secondAdmin.account.id,
      2,
      'ACCEPTED',
    );

    expect(repeated.revision).toBe(2);

    expect(repeated.collaborators[0].respondedAt)
      .toEqual(first.collaborators[0].respondedAt);

    expect(repeated.collaborators[0].respondedByAccountId)
      .toBe(f.collaboratorAdmin.account.id);
  });

  it('rejects reversing an already accepted invitation', async () => {
    const f = await collaborationFixture();

    await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'ACCEPTED',
    );

    await expect(
      service.respondToInvitation(
        f.event.id,
        f.target.id,
        f.collaboratorAdmin.account.id,
        2,
        'DECLINED',
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'ALREADY_DECIDED',
      }),
    });
  });

  it('invalidates accepted consent after an actual event edit', async () => {
    const f = await collaborationFixture();

    await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'ACCEPTED',
    );

    const updated = await service.saveEvent(
      f.event.id,
      f.admin.account.id,
      {
        ...saveDto(f.dto, 2),
        title: 'Updated collaborative workshop',
      },
    );

    expect(updated.revision).toBe(3);

    expect(updated.collaborators[0])
      .toMatchObject({
        status: 'PENDING',
        acceptedRevision: null,
        consentCurrent: false,
        respondedByAccountId: null,
        respondedAt: null,
      });

    const renewed = await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      3,
      'ACCEPTED',
    );

    expect(renewed.collaborators[0])
      .toMatchObject({
        status: 'ACCEPTED',
        acceptedRevision: 3,
        consentCurrent: true,
      });
  });

  it('preserves accepted consent on an unchanged save', async () => {
    const f = await collaborationFixture();

    await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'ACCEPTED',
    );

    const updated = await service.saveEvent(
      f.event.id,
      f.admin.account.id,
      saveDto(f.dto, 2),
    );

    expect(updated.revision).toBe(2);

    expect(updated.collaborators[0])
      .toMatchObject({
        status: 'ACCEPTED',
        acceptedRevision: 2,
        consentCurrent: true,
      });
  });

  it('preserves declined invitations after an event edit', async () => {
    const f = await collaborationFixture();

    await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'DECLINED',
      'Unavailable',
    );

    const updated = await service.saveEvent(
      f.event.id,
      f.admin.account.id,
      {
        ...saveDto(f.dto, 2),
        title: 'Updated event after decline',
      },
    );

    expect(updated.revision).toBe(3);

    expect(updated.collaborators[0])
      .toMatchObject({
        status: 'DECLINED',
        responseNote: 'Unavailable',
      });
  });

  it('allows explicitly reinviting a declined club', async () => {
    const f = await collaborationFixture();

    await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'DECLINED',
    );

    const updated = await service.inviteClub(
      f.event.id,
      f.admin.account.id,
      {
        clubId: f.target.id,
        expectedRevision: 2,
      },
    );

    expect(updated.revision).toBe(3);

    expect(updated.collaborators)
      .toHaveLength(1);

    expect(updated.collaborators[0])
      .toMatchObject({
        status: 'PENDING',
        respondedAt: null,
        acceptedRevision: null,
        responseNote: null,
      });
  });

  it('invalidates existing consent when another collaborator is added', async () => {
    const f = await collaborationFixture();

    await service.respondToInvitation(
      f.event.id,
      f.target.id,
      f.collaboratorAdmin.account.id,
      2,
      'ACCEPTED',
    );

    const thirdClub = await createClub();

    const updated = await service.inviteClub(
      f.event.id,
      f.admin.account.id,
      {
        clubId: thirdClub.id,
        expectedRevision: 2,
      },
    );

    expect(updated.revision).toBe(3);

    expect(updated.collaborators)
      .toHaveLength(2);

    expect(
      updated.collaborators.every(
        item =>
          item.status === 'PENDING' &&
          item.acceptedRevision === null,
      ),
    ).toBe(true);
  });

  it('allows multiple collaborators to accept the same revision', async () => {
    const f = await collaborationFixture();

    const thirdClub = await createClub();

    const thirdAdmin = await createAdmin(
      thirdClub.id,
    );

    await service.inviteClub(
      f.event.id,
      f.admin.account.id,
      {
        clubId: thirdClub.id,
        expectedRevision: 2,
      },
    );

    await Promise.all([
      service.respondToInvitation(
        f.event.id,
        f.target.id,
        f.collaboratorAdmin.account.id,
        3,
        'ACCEPTED',
      ),

      service.respondToInvitation(
        f.event.id,
        thirdClub.id,
        thirdAdmin.account.id,
        3,
        'ACCEPTED',
      ),
    ]);

    const current =
      await service.findManagedEvent(
        f.event.id,
        f.admin.account.id,
      );

    expect(current.revision).toBe(3);

    expect(current.collaborators)
      .toHaveLength(2);

    expect(
      current.collaborators.every(
        item =>
          item.status === 'ACCEPTED' &&
          item.acceptedRevision === 3 &&
          item.consentCurrent,
      ),
    ).toBe(true);
  });

  it('allows only one outcome for concurrent opposite decisions', async () => {
    const f = await collaborationFixture();

    const secondAdmin = await createAdmin(
      f.target.id,
      'SECOND_ADMIN',
    );

    const results = await Promise.allSettled([
      service.respondToInvitation(
        f.event.id,
        f.target.id,
        f.collaboratorAdmin.account.id,
        2,
        'ACCEPTED',
      ),

      service.respondToInvitation(
        f.event.id,
        f.target.id,
        secondAdmin.account.id,
        2,
        'DECLINED',
      ),
    ]);

    expect(
      results.filter(
        result => result.status === 'fulfilled',
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        result => result.status === 'rejected',
      ),
    ).toHaveLength(1);

    const rejected = results.find(
      result => result.status === 'rejected',
    );

    if (rejected?.status === 'rejected') {
      expect(rejected.reason)
        .toMatchObject({
          status: 409,
          response: expect.objectContaining({
            code: 'ALREADY_DECIDED',
          }),
        });
    }

    const invitation =
      await prisma.eventClub.findFirstOrThrow({
        where: {
          eventId: f.event.id,
          clubId: f.target.id,
        },
      });

    expect(['ACCEPTED', 'DECLINED'])
      .toContain(invitation.status);

    expect(invitation.respondedAt)
      .not.toBeNull();

    if (invitation.status === 'ACCEPTED') {
      expect(invitation.acceptedRevision)
        .toBe(2);

      expect(invitation.respondedByAccountId)
        .toBe(f.collaboratorAdmin.account.id);
    } else {
      expect(invitation.acceptedRevision)
        .toBeNull();

      expect(invitation.respondedByAccountId)
        .toBe(secondAdmin.account.id);
    }
  });

  it('allows invited administrators to review but not edit the event', async () => {
    const f = await collaborationFixture();

    const result =
      await service.findManagedEvent(
        f.event.id,
        f.collaboratorAdmin.account.id,
      );

    expect(result.managementRole)
      .toBe('COLLABORATOR');

    expect(result.permissions.canRespond)
      .toBe(true);

    expect(result.permissions.canEdit)
      .toBe(false);

    expect(result.permissions.canDelete)
      .toBe(false);

    await expect(
      service.saveEvent(
        f.event.id,
        f.collaboratorAdmin.account.id,
        saveDto(f.dto, 2),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('returns collaborative events in the invited club management list', async () => {
    const f = await collaborationFixture();

    const result =
      await service.findManagedEvents(
        f.target.id,
        f.collaboratorAdmin.account.id,
        {
          page: 1,
          limit: 20,
        },
      );

    expect(result.total).toBe(1);

    expect(result.items[0].id)
      .toBe(f.event.id);

    expect(result.items[0].managementRole)
      .toBe('COLLABORATOR');
  });

  it('returns the correct invitations in the club inbox', async () => {
    const f = await collaborationFixture();

    const unrelated = await collaborationFixture();

    const result =
      await service.findClubInvitations(
        f.target.id,
        f.collaboratorAdmin.account.id,
        {
          page: 1,
          limit: 20,
          status: 'PENDING',
        },
      );

    expect(result.total).toBe(1);

    expect(result.items[0].event.id)
      .toBe(f.event.id);

    expect(
      result.items.map(item => item.event.id),
    ).not.toContain(unrelated.event.id);

    await expect(
      service.findClubInvitations(
        f.target.id,
        unrelated.collaboratorAdmin.account.id,
        {
          page: 1,
          limit: 20,
        },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('removes collaborator management access when the invitation is removed', async () => {
    const f = await collaborationFixture();

    await service.removeCollaboratingClub(
      f.event.id,
      f.target.id,
      f.admin.account.id,
      2,
    );

    await expect(
      service.findManagedEvent(
        f.event.id,
        f.collaboratorAdmin.account.id,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('never exposes another collaborator private response note', async () => {
    const f = await collaborationFixture();

    const thirdClub = await createClub();

    const thirdAdmin = await createAdmin(
      thirdClub.id,
    );

    await service.inviteClub(
      f.event.id,
      f.admin.account.id,
      {
        clubId: thirdClub.id,
        expectedRevision: 2,
      },
    );

    await service.respondToInvitation(
      f.event.id,
      thirdClub.id,
      thirdAdmin.account.id,
      3,
      'DECLINED',
      'Private scheduling explanation',
    );

    const collaboratorView =
      await service.findManagedEvent(
        f.event.id,
        f.collaboratorAdmin.account.id,
      );

    const hiddenResponse =
      collaboratorView.collaborators.find(
        item => item.clubId === thirdClub.id,
      );

    expect(hiddenResponse)
      .toMatchObject({
        status: 'DECLINED',
        responseNote: null,
        respondedByAccountId: null,
        respondedAt: null,
      });

    const organizerView =
      await service.findManagedEvent(
        f.event.id,
        f.admin.account.id,
      );

    expect(
      organizerView.collaborators.find(
        item => item.clubId === thirdClub.id,
      )?.responseNote,
    ).toBe('Private scheduling explanation');
  });
});
describe('Sprint 8C - Student event eligibility and pricing', () => {
  function eligibilityService() {
    return new EventEligibilityService(
  prisma,
)
  }

  async function publishedFixture() {
    const f = await fixture();

    // Synthetic published event used only
    // inside the isolated test database.

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        status: EventStatus.PUBLISHED,

        publishedAt: new Date(),
      },
    });

    return f;
  }

  async function addMembership(
    clubId: string,

    studentId: string,

    activatedAt: Date,

    expiresAt: Date,
  ) {
    return prisma.membership.create({
      data: {
        clubId,
        studentId,
        activatedAt,
        expiresAt,
      },
    });
  }

  it('returns the nonmember fee for an eligible ordinary student', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      isMember: false,

      tier: 'NON_MEMBER',

      amount: '20.00',

      currency: 'ILS',

      reasons: [],

      canRegister: true,
    });
  });

  it('returns the member fee for an active organizer club member', async () => {
    const f = await publishedFixture();
    const student = await createStudent();

const now = Date.now();

await addMembership(
  f.club.id,

  student.student.id,

  new Date(now - DAY_MS),

  new Date(now + 365 * DAY_MS),
);

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      isMember: true,

      tier: 'MEMBER',

      amount: '10.00',
    });
  });

  it('returns the nonmember fee for an expired membership', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    const now = Date.now();

    await addMembership(
      f.club.id,

      student.student.id,

      new Date(
        now - 400 * DAY_MS,
      ),

      new Date(
        now - 35 * DAY_MS,
      ),
    );

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      isMember: false,

      amount: '20.00',
    });
  });

  it('does not grant member pricing for future prepaid membership', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    const now = Date.now();

    await addMembership(
      f.club.id,

      student.student.id,

      new Date(
        now + DAY_MS,
      ),

      new Date(
        now + 366 * DAY_MS,
      ),
    );

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      isMember: false,

      tier: 'NON_MEMBER',
    });
  });

  it('rejects nonmembers for members-only events', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        eligibility:
          EventEligibility.CLUB_MEMBERS,

        nonMemberFee: '0.00',
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: false,

      reasons: [
        'MEMBERSHIP_REQUIRED',
      ],

      amount: null,

      tier: null,
    });
  });

  it('allows active members to attend members-only events', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

const now = Date.now();

await addMembership(
  f.club.id,

  student.student.id,

  new Date(now - DAY_MS),

  new Date(now + 365 * DAY_MS),
);

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        eligibility:
          EventEligibility.CLUB_MEMBERS,

        nonMemberFee: '0.00',
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({

  eligible: true,

  isMember: true,

  isOrganizer: false,

  tier: 'MEMBER',

  amount: '10.00',

  canRegister: true,

    });
  });

  it('allows a student matching the selected faculty', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    await prisma.eventEligibleFaculty.create({
      data: {
        eventId: f.event.id,

        facultyId: student.faculty.id,
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result.eligible)
      .toBe(true);
  });

  it('allows a student matching the selected major even when the faculty selection does not match', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    await prisma.eventEligibleFaculty.create({
      data: {
        eventId: f.event.id,

        facultyId: f.admin.faculty.id,
      },
    });

    await prisma.eventEligibleMajor.create({
      data: {
        eventId: f.event.id,

        majorId: student.major.id,
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result.eligible)
      .toBe(true);

    expect(result.reasons)
      .toEqual([]);
  });

  it('rejects students who do not match academic restrictions', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    await prisma.eventEligibleFaculty.create({
      data: {
        eventId: f.event.id,

        facultyId: f.admin.faculty.id,
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: false,

      reasons: [
        'ACADEMIC_RESTRICTION',
      ],

      amount: null,
    });
  });

  it('requires both academic and membership eligibility when both restrictions exist', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        eligibility:
          EventEligibility.CLUB_MEMBERS,

        nonMemberFee: '0.00',
      },
    });

    await prisma.eventEligibleFaculty.create({
      data: {
        eventId: f.event.id,

        facultyId: student.faculty.id,
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: false,

      reasons: [
        'MEMBERSHIP_REQUIRED',
      ],

      amount: null,
    });
  });

  it('grants member pricing to a member of an accepted collaborating club', async () => {
    const f = await fixture();

    const collaborator =
      await createClub();

    const collaboratorAdmin =
      await createAdmin(
        collaborator.id,
      );

    await service.inviteClub(
      f.event.id,

      f.admin.account.id,

      {
        clubId: collaborator.id,

        expectedRevision: 1,
      },
    );

    await service.respondToInvitation(
      f.event.id,

      collaborator.id,

      collaboratorAdmin.account.id,

      2,

      'ACCEPTED',
    );

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        status: EventStatus.PUBLISHED,

        publishedAt: new Date(),
      },
    });


    const student = await createStudent();

const now = Date.now();

await addMembership(
  collaborator.id,

  student.student.id,

  new Date(now - DAY_MS),

  new Date(now + 365 * DAY_MS),
);

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

  isMember: true,

  isOrganizer: false,

  tier: 'MEMBER',

  amount: '10.00',

  canRegister: true,
    });
  });

  it('does not grant member pricing through a pending collaboration', async () => {
    const f = await fixture();

    const collaborator =
      await createClub();

    const collaboratorAdmin =
      await createAdmin(
        collaborator.id,
      );

    await service.inviteClub(
      f.event.id,

      f.admin.account.id,

      {
        clubId: collaborator.id,

        expectedRevision: 1,
      },
    );

    // Deliberately inconsistent fixture
    // to verify defensive pricing logic.

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        status: EventStatus.PUBLISHED,

        publishedAt: new Date(),
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          collaboratorAdmin.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      isMember: false,

      tier: 'NON_MEMBER',

      amount: '20.00',
    });
  });

  it('returns zero pricing for an eligible student attending a free event', async () => {
    const f = await publishedFixture();

    const student = await createStudent();

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        isFree: true,

        memberFee: '0.00',

        nonMemberFee: '0.00',
      },
    });

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      amount: '0.00',

      canRegister: true,
    });
  });

  it('does not expose eligibility quotes for unpublished drafts', async () => {
    const f = await fixture();

    await expect(
      eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        ),
    ).rejects.toThrow(
      NotFoundException,
    );
  });

it('does not create attendee or organizer registrations when calculating eligibility', async () => {
  const f = await publishedFixture();

  const student = await createStudent();

  await eligibilityService().getStudentEligibility(
    f.event.id,
    student.account.id,
  );

  await eligibilityService().getStudentEligibility(
    f.event.id,
    f.admin.account.id,
  );

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,
        accountId: student.account.id,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,
        participationType: 'ATTENDEE',
      },
    }),
  ).toBe(0);

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,
        participationType: 'ORGANIZER',
      },
    }),
  ).toBe(0);
});
});
describe('Sprint 8D - Event submission and reviewer assignment', () => {
  async function createSupervisor(
    clubIds: string[],
  ) {
    const id = suffix();

    const faculty =
      await prisma.faculty.create({
        data: {
          name: `S8 Supervisor Faculty ${id}`,
        },
      });

    const account =
      await prisma.account.create({
        data: {
          email:
            `s8-supervisor-${id}@example.com`,

          passwordHash:
            'integration-test-only',

          role: 'SUPERVISOR',

          status: 'ACTIVE',
        },
      });

    const supervisor =
      await prisma.supervisorProfile.create({
        data: {
          fullName:
            `Sprint 8 Supervisor ${id}`,

          accountId:
            account.id,

          facultyId:
            faculty.id,
        },
      });

    await prisma.club.updateMany({
      where: {
        id: {
          in: clubIds,
        },
      },

      data: {
        supervisorId:
          supervisor.id,
      },
    });

    return {
      account,

      supervisor,
    };
  }

  it('creates a supervisor approval and one institutional Deanship approval', async () => {
    const f = await fixture();

    const reviewer =
      await createSupervisor([
        f.club.id,
      ]);

    const submitted =
      await service.submitEvent(
        f.event.id,

        f.admin.account.id,

        1,
      );

    expect(submitted.status)
      .toBe('PENDING_APPROVAL');

    expect(submitted.revision)
      .toBe(1);

    expect(submitted.approvalRound)
      .toBe(1);

    expect(submitted.submittedAt)
      .not.toBeNull();

    expect(submitted.publishedAt)
      .toBeNull();

    const approvals =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,
        },
      });

    expect(approvals)
      .toHaveLength(2);

    expect(approvals)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            reviewerType: 'SUPERVISOR',

            supervisorId:
              reviewer.supervisor.id,

            reviewerAccountId:
              reviewer.account.id,

            coveredClubIds: [
              f.club.id,
            ],

            status: 'PENDING',

            round: 1,

            revision: 1,
          }),

          expect.objectContaining({
            reviewerKey: 'DEANSHIP',

            reviewerType: 'DEANSHIP',

            supervisorId: null,

            reviewerAccountId: null,

            status: 'PENDING',
          }),
        ]),
      );
  });

  it('rejects submission when the organizer has no supervisor', async () => {
    const f = await fixture();

    await expect(
      service.submitEvent(
        f.event.id,

        f.admin.account.id,

        1,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'SUPERVISOR_REQUIRED',
      }),
    });

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    expect(stored.status)
      .toBe('DRAFT');

    expect(stored.approvalRound)
      .toBe(0);

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(0);
  });

  it('rejects submission with pending collaboration consent', async () => {
    const f = await fixture();

    const target =
      await createClub();

    await createSupervisor([
      f.club.id,

      target.id,
    ]);

    await service.inviteClub(
      f.event.id,

      f.admin.account.id,

      {
        clubId: target.id,

        expectedRevision: 1,
      },
    );

    await expect(
      service.submitEvent(
        f.event.id,

        f.admin.account.id,

        2,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'COLLABORATION_PENDING',
      }),
    });

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(0);
  });

  it('deduplicates a supervisor responsible for two participating clubs', async () => {
    const f = await fixture();

    const target =
      await createClub();

    const targetAdmin =
      await createAdmin(target.id);

    const reviewer =
      await createSupervisor([
        f.club.id,

        target.id,
      ]);

    await service.inviteClub(
      f.event.id,

      f.admin.account.id,

      {
        clubId: target.id,

        expectedRevision: 1,
      },
    );

    await service.respondToInvitation(
      f.event.id,

      target.id,

      targetAdmin.account.id,

      2,

      'ACCEPTED',
    );

    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      2,
    );

    const approvals =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,
        },
      });

    expect(approvals)
      .toHaveLength(2);

    const supervisorApproval =
      approvals.find(
        item =>
          item.reviewerType ===
          'SUPERVISOR',
      );

    expect(
      supervisorApproval?.supervisorId,
    ).toBe(reviewer.supervisor.id);

    expect(
      supervisorApproval?.coveredClubIds.sort(),
    ).toEqual(
      [
        f.club.id,

        target.id,
      ].sort(),
    );
  });

  it('requires separate approvals for distinct supervisors', async () => {
    const f = await fixture();

    const target =
      await createClub();

    const targetAdmin =
      await createAdmin(target.id);

    await createSupervisor([
      f.club.id,
    ]);

    await createSupervisor([
      target.id,
    ]);

    await service.inviteClub(
      f.event.id,

      f.admin.account.id,

      {
        clubId: target.id,

        expectedRevision: 1,
      },
    );

    await service.respondToInvitation(
      f.event.id,

      target.id,

      targetAdmin.account.id,

      2,

      'ACCEPTED',
    );

    const submitted =
      await service.submitEvent(
        f.event.id,

        f.admin.account.id,

        2,
      );

    expect(
      submitted.approvalSummary.required,
    ).toBe(3);

    expect(
      submitted.approvalSummary.pending,
    ).toBe(3);

    expect(
      submitted.approvalSummary.approved,
    ).toBe(0);
  });

  it('preserves the submitted proposal in every approval snapshot', async () => {
    const f = await fixture();

    await createSupervisor([
      f.club.id,
    ]);

    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      1,
    );

    const approvals =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,
        },
      });

    expect(approvals)
      .toHaveLength(2);

    for (const approval of approvals) {
      expect(
        approval.proposalSnapshot,
      ).toMatchObject({
        eventId: f.event.id,

        revision: 1,

        title: f.dto.title,

        organizerClubId: f.club.id,

        memberFee: '10.00',

        nonMemberFee: '20.00',

        currency: 'ILS',
      });

      expect(
        approval.proposalSnapshot,
      ).not.toHaveProperty(
        'meetingLink',
      );
    }
  });

  it('prevents duplicate approval rounds from concurrent submission requests', async () => {
    const f = await fixture();

    await createSupervisor([
      f.club.id,
    ]);

    const results =
      await Promise.allSettled([
        service.submitEvent(
          f.event.id,

          f.admin.account.id,

          1,
        ),

        service.submitEvent(
          f.event.id,

          f.admin.account.id,

          1,
        ),
      ]);

expect(
  results.filter(
    result =>
      result.status === 'fulfilled',
  ),
).toHaveLength(2);

expect(
  results.filter(
    result =>
      result.status === 'rejected',
  ),
).toHaveLength(0);


    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    expect(stored.approvalRound)
      .toBe(1);

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(2);
  });

  it('keeps submitted events hidden from the public API', async () => {
    const f = await fixture();

    await createSupervisor([
      f.club.id,
    ]);

    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      1,
    );

    await expect(
      publicService.findOne(
        f.event.id,
      ),
    ).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects incomplete proposals without creating approval records', async () => {
    const f = await fixture();

    await createSupervisor([
      f.club.id,
    ]);

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 1),

        description: '',
      },
    );

    await expect(
      service.submitEvent(
        f.event.id,

        f.admin.account.id,

        2,
      ),
    ).rejects.toThrow(
      BadRequestException,
    );

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(0);

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    expect(stored.status)
      .toBe('DRAFT');
  });

async function submittedFixture() {
  const f = await fixture();

  const reviewer =
    await createSupervisor([
      f.club.id,
    ]);

  await service.submitEvent(
    f.event.id,

    f.admin.account.id,

    1,
  );

  return {
    ...f,

    reviewer,

    approvals:
      new EventApprovalService(
        prisma,
        createOrganizerParticipationService(),
      )
,

    decisionDto: {
      expectedRevision: 1,

      expectedRound: 1,
    },
  };
}

it('allows Deanship to approve before the supervisor', async () => {
  const f = await submittedFixture();

  const result =
    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

  expect(result.status)
    .toBe('PENDING_APPROVAL');

  expect(result.publishedAt)
    .toBeNull();

  expect(result.decision.status)
    .toBe('APPROVED');

  expect(result.decision.reviewerAccountId)
    .toBe(f.admin.deanship.id);
});

it('automatically publishes after the final required approval', async () => {
  const f = await submittedFixture();

  await f.approvals.decide(
    f.event.id,

    f.reviewer.account.id,

    f.decisionDto,

    'APPROVED',
  );

  const result =
    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

  expect(result.status)
    .toBe('PUBLISHED');

  expect(result.publishedAt)
    .not.toBeNull();

  expect(result.revision)
    .toBe(1);

  expect(result.approvalRound)
    .toBe(1);

  expect(
    await prisma.eventApproval.count({
      where: {
        eventId: f.event.id,

        status: 'APPROVED',
      },
    }),
  ).toBe(2);

  const publicEvent =
    await publicService.findOne(
      f.event.id,
    );

  expect(publicEvent.id)
    .toBe(f.event.id);
});

function registrationService() {
  return new EventRegistrationsService(
    prisma,
    new EventEligibilityService(prisma),
    new EventRegistrationLifecycleService(),
  );
}

async function convertAttendeeThroughCollaboration(
  f: Awaited<ReturnType<typeof submittedFixture>>,
  studentId: string,
) {
  const collaborator = await createClub();

  await prisma.membership.create({
  data: {
    clubId: collaborator.id,
    studentId,
    activatedAt: new Date(Date.now() - DAY_MS),
    expiresAt: new Date(Date.now() + 300 * DAY_MS),
  },
});

  await prisma.boardAppointment.create({
    data: {
      clubId: collaborator.id,
      studentId,
      position: 'Board Member',
      startDate: new Date(Date.now() - DAY_MS),
      endDate: new Date(Date.now() + 180 * DAY_MS),
    },
  });

  await approveNewOrganizerCollaboration(
    f,
    collaborator,
  );

  return collaborator;
}

async function approveNewOrganizerCollaboration(
  f: Awaited<ReturnType<typeof submittedFixture>>,
  collaborator: Awaited<ReturnType<typeof createClub>>,
  existingAdmin?: Awaited<ReturnType<typeof createAdmin>>,
) {
const admin =
  existingAdmin ??
  await createAdmin(collaborator.id);

  const supervisor = await createSupervisor([
    collaborator.id,
  ]);

  const eventId = f.event.id;

  const current = await prisma.event.findUniqueOrThrow({
    where: {
      id: eventId,
    },
  });

const revisions = new EventRevisionsService(
  prisma,
  adminService,
  createOrganizerParticipationService(),
);
  const candidate = await revisions.createDraft(
    eventId,
    f.admin.account.id,
    {
      baseRevision: current.revision,
      startsAt: current.startsAt!.toISOString(),
      endsAt: current.endsAt?.toISOString() ?? null,
      registrationDeadlineAt:
        current.registrationDeadlineAt!.toISOString(),
      deliveryMode: current.deliveryMode!,
      location: current.location!,
      capacity: current.capacity,
      issuesCertificate: current.issuesCertificate,
      collaboratingClubIds: [collaborator.id],
    },
  );

  await revisions.submitRevision(
    eventId,
    candidate.id,
    f.admin.account.id,
  );

  await revisions.decideCollaboration(
    eventId,
    candidate.id,
    collaborator.id,
    admin.account.id,
    'ACCEPT',
  );

  await revisions.decideRevision(
    eventId,
    candidate.id,
    supervisor.account.id,
    'APPROVE',
  );

  await revisions.decideRevision(
    eventId,
    candidate.id,
    f.reviewer.account.id,
    'APPROVE',
  );

  await revisions.decideRevision(
    eventId,
    candidate.id,
    f.admin.deanship.id,
    'APPROVE',
  );

  const applied = await prisma.event.findUniqueOrThrow({
    where: {
      id: eventId,
    },
  });

  expect(applied.revision).toBe(
    candidate.proposedRevision,
  );

  return candidate;
}

describe('Sprint 9C - Organizer participation', () => {

  async function grantBoardQualification(
  clubId: string,

  studentId: string,
) {
  const now = Date.now();

  const membership =
    await prisma.membership.create({
      data: {
        clubId,

        studentId,

        activatedAt:
          new Date(now - DAY_MS),

        expiresAt:
          new Date(now + 300 * DAY_MS),
      },
    });

  const appointment =
    await prisma.boardAppointment.create({
      data: {
        clubId,

        studentId,

        position: `Board Member ${suffix()}`,

        startDate: getLocalBoardDate(
          new Date(now),
        ),

        endDate: getLocalBoardDate(
          new Date(now + 90 * DAY_MS),
        ),
      },
    });

  return {
    membership,

    appointment,
  };
}

  async function publishEvent(
    f: Awaited<ReturnType<typeof submittedFixture>>,
  ) {
    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );
  }


  async function expectOrdinaryAttendee(
  eventId: string,
  accountId: string,
) {
  const eligibility = new EventEligibilityService(prisma);

  const quote = await eligibility.getStudentEligibility(
    eventId,
    accountId,
  );

  expect(quote).toMatchObject({
    eligible: true,
    isOrganizer: false,
    tier: 'MEMBER',
    amount: '10.00',
    canRegister: true,
  });

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId,
          accountId,
        },
      },
    }),
  ).toBeNull();
}

  async function getRegistration(
    eventId: string,

    accountId: string,
  ) {
    return prisma.eventRegistration.findUniqueOrThrow({
      where: {
        eventId_accountId: {
          eventId,

          accountId,
        },
      },
    });
  }

  async function addBoardMember(
    clubId: string,

    options: {
      future?: boolean;

      expiredMembership?: boolean;
    } = {},
  ) {
    const student = await createStudent();

    const now = Date.now();

    const membership =
      await prisma.membership.create({
        data: {
          clubId,

          studentId: student.student.id,

          activatedAt: new Date(
            now - 30 * DAY_MS,
          ),

          expiresAt: options.expiredMembership
            ? new Date(now - DAY_MS)
            : new Date(now + 300 * DAY_MS),
        },
      });

    const appointment =
      await prisma.boardAppointment.create({
        data: {
          clubId,

          studentId: student.student.id,

          position: `Board Member ${suffix()}`,

          startDate: getLocalBoardDate(
            new Date(
              options.future
                ? now + 5 * DAY_MS
                : now - DAY_MS,
            ),
          ),

          endDate: getLocalBoardDate(
            new Date(now + 90 * DAY_MS),
          ),
        },
      });

    return {
      ...student,

      membership,

      appointment,
    };
  }

function createBoardService() {
  return new BoardAppointmentsService(
    prisma,

    new ClubEligibilityService(prisma),
  );
}

function boardDateAfter(days: number): string {
  return getLocalBoardDate(
    new Date(Date.now() + days * DAY_MS),
  ).toISOString().slice(0, 10);
}

async function createCoveredBoardCandidate(
  clubId: string,
) {
  const student = await createStudent();

  const membership =
    await prisma.membership.create({
      data: {
        clubId,

        studentId: student.student.id,

        activatedAt:
          new Date(Date.now() - DAY_MS),

        expiresAt:
          new Date(Date.now() + 300 * DAY_MS),
      },
    });

  return {
    ...student,

    membership,
  };
}

  it('automatically creates confirmed organizer participation on publication', async () => {
    const f = await submittedFixture();

    expect(
      await prisma.eventRegistration.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(0);

    await publishEvent(f);

    const registration =
      await getRegistration(
        f.event.id,

        f.admin.account.id,
      );

    expect(registration).toMatchObject({
      participationType: 'ORGANIZER',

      status: 'CONFIRMED',

      paymentStatus: 'NOT_REQUIRED',

      quotedTier: 'ORGANIZER',

      generation: 1,

      organizerClubIds: [
        f.club.id,
      ],

      registeredRevision: 1,

      paymentDeadlineAt: null,
    });

    expect(
      registration.amountDue.toFixed(2),
    ).toBe('0.00');

    expect(
      registration.confirmedAt,
    ).not.toBeNull();

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId: registration.id,

          generation: 1,
        },
      }),
    ).toBe(2);

    expect(
      await prisma.payment.count({
        where: {
          eventRegistrationId:
            registration.id,
        },
      }),
    ).toBe(0);
  });

  it('does not count confirmed organizers against attendee capacity', async () => {
    const f = await submittedFixture();

    await publishEvent(f);

    const capacity =
      await prisma.$transaction(tx =>
        getEventCapacity(
          tx,

          f.event.id,

          50,
        ),
      );

    expect(capacity).toMatchObject({
      capacity: 50,

      confirmedAttendeeCount: 0,

      remainingSeats: 50,

      isFull: false,
    });

    expect(
      await prisma.eventRegistration.count({
        where: {
          eventId: f.event.id,

          participationType: 'ORGANIZER',

          status: 'CONFIRMED',
        },
      }),
    ).toBe(1);
  });

  it('qualifies effective board members without granting administrator access', async () => {
    const f = await submittedFixture();

    const boardMember =
      await addBoardMember(
        f.club.id,
      );

    await publishEvent(f);

    const registration =
      await getRegistration(
        f.event.id,

        boardMember.account.id,
      );

    expect(registration).toMatchObject({
      participationType: 'ORGANIZER',

      status: 'CONFIRMED',

      paymentStatus: 'NOT_REQUIRED',
    });

    expect(
      await prisma.clubAdminAssignment.count({
        where: {
          clubId: f.club.id,

          accountId:
            boardMember.account.id,

          revokedAt: null,
        },
      }),
    ).toBe(0);

    await expect(
      adminService.assertCanManageClub(
        f.club.id,

        boardMember.account.id,
      ),
    ).rejects.toThrow(
      ForbiddenException,
    );

    const eligibility =
      new EventEligibilityService(
        prisma,
      );

    const quote =
      await eligibility.getStudentEligibility(
        f.event.id,

        boardMember.account.id,
      );

    expect(quote).toMatchObject({
      eligible: true,

      isOrganizer: true,

      tier: 'ORGANIZER',

      amount: '0.00',

      canRegister: false,
    });
  });

  it('preserves organizer identity and history during repeated concurrent eligibility retrieval', async () => {
    const f = await submittedFixture();

    await publishEvent(f);

    const before =
      await getRegistration(
        f.event.id,

        f.admin.account.id,
      );

 await Promise.all([
  new EventEligibilityService(prisma).getStudentEligibility(
    f.event.id,
    f.admin.account.id,
  ),
  new EventEligibilityService(prisma).getStudentEligibility(
    f.event.id,
    f.admin.account.id,
  ),
]);

    const after =
      await getRegistration(
        f.event.id,

        f.admin.account.id,
      );

    expect(after).toEqual(before);

    expect(
      await prisma.eventRegistration.count({
        where: {
          eventId: f.event.id,

          accountId: f.admin.account.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId: before.id,
        },
      }),
    ).toBe(2);
  });

  it('excludes board appointments that have not started', async () => {
    const f = await submittedFixture();

    const boardMember =
      await addBoardMember(
        f.club.id,

        {
          future: true,
        },
      );

    await publishEvent(f);

    expect(
      await prisma.eventRegistration.findUnique({
        where: {
          eventId_accountId: {
            eventId: f.event.id,

            accountId:
              boardMember.account.id,
          },
        },
      }),
    ).toBeNull();
  });

  it('excludes board members whose same-club membership has expired', async () => {
    const f = await submittedFixture();

    const boardMember =
      await addBoardMember(
        f.club.id,

        {
          expiredMembership: true,
        },
      );

    await publishEvent(f);

    expect(
      await prisma.eventRegistration.findUnique({
        where: {
          eventId_accountId: {
            eventId: f.event.id,

            accountId:
              boardMember.account.id,
          },
        },
      }),
    ).toBeNull();
  });

 it('preserves organizer participation after the final qualifying appointment ends', async () => {
  const f = await submittedFixture();

  const boardMember = await addBoardMember(f.club.id);

  await publishEvent(f);

  const before = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  expect(before.status).toBe('CONFIRMED');

  await prisma.boardAppointment.update({
    where: {
      id: boardMember.appointment.id,
    },
    data: {
      endedAt: new Date(),
    },
  });

  const eligibility = new EventEligibilityService(prisma);

  const quote = await eligibility.getStudentEligibility(
    f.event.id,
    boardMember.account.id,
  );

  expect(quote).toMatchObject({
    isOrganizer: true,
    tier: 'ORGANIZER',
    amount: '0.00',
    canRegister: false,
  });

  const after = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  expect(after).toEqual(before);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,
        kind: 'REVOKED',
      },
    }),
  ).toBe(0);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: before.id,
      },
    }),
  ).toBe(0);
});

  it('preserves historical organizer participation after an event starts', async () => {
    const f = await submittedFixture();

    const boardMember =
      await addBoardMember(
        f.club.id,
      );

    await publishEvent(f);

    const before =
      await getRegistration(
        f.event.id,

        boardMember.account.id,
      );

    const startedAt =
      new Date(
        Date.now() - 60 * 60 * 1000,
      );

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        startsAt: startedAt,

        registrationDeadlineAt:
          new Date(
            startedAt.getTime() - DAY_MS,
          ),
      },
    });

    await prisma.boardAppointment.update({
      where: {
        id: boardMember.appointment.id,
      },

      data: {
        endedAt: new Date(),
      },
    });

    await registrationService().findMyRegistrations(
      boardMember.account.id,
      { participationType: 'ORGANIZER' },
    );

    const after =
      await getRegistration(
        f.event.id,

        boardMember.account.id,
      );

    expect(after).toEqual(before);

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId: before.id,

          kind: 'REVOKED',
        },
      }),
    ).toBe(0);
  });

it('converts a confirmed free attendee when a new organizing club joins and releases the seat', async () => {    const f = await submittedFixture();

    await publishEvent(f);

    const student = await createStudent();

    const original =
      await prisma.eventRegistration.create({
        data: {
          eventId: f.event.id,

          accountId: student.account.id,

          participationType: 'ATTENDEE',

          generation: 1,

          quotedTier: 'NON_MEMBER',

          currency: 'ILS',

          registeredRevision: 1,

          status: 'CONFIRMED',

          paymentStatus: 'NOT_REQUIRED',

          amountDue: '0.00',

          confirmedAt: new Date(),
        },
      });

    const before =
      await prisma.$transaction(tx =>
        getEventCapacity(
          tx,

          f.event.id,

          50,
        ),
      );

    expect(before.confirmedAttendeeCount)
      .toBe(1);

   const collaborator = await createClub();

await grantBoardQualification(
  collaborator.id,
  student.student.id,
);

await approveNewOrganizerCollaboration(
  f,
  collaborator,
);

    const converted =
      await getRegistration(
        f.event.id,

        student.account.id,
      );

    expect(converted).toMatchObject({
      id: original.id,

      generation: 2,

      participationType: 'ORGANIZER',

      status: 'CONFIRMED',

      paymentStatus: 'NOT_REQUIRED',

      quotedTier: 'ORGANIZER',
    });

    expect(
      converted.amountDue.toFixed(2),
    ).toBe('0.00');

    const after =
      await prisma.$transaction(tx =>
        getEventCapacity(
          tx,

          f.event.id,

          50,
        ),
      );

    expect(after.confirmedAttendeeCount)
      .toBe(0);

    expect(after.remainingSeats)
      .toBe(50);

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId: original.id,

          generation: 1,

          kind: 'CONVERTED',
        },
      }),
    ).toBe(1);

    expect(
      await prisma.payment.count({
        where: {
          eventRegistrationId: original.id,
        },
      }),
    ).toBe(0);
  });

  it('converts a paid attendee into an organizer and preserves a single full refund obligation', async () => {
  const f = await submittedFixture();

  await publishEvent(f);

  const student = await createStudent();

  const original =
    await prisma.eventRegistration.create({
      data: {
        eventId: f.event.id,

        accountId: student.account.id,

        participationType: 'ATTENDEE',

        generation: 1,

        quotedTier: 'NON_MEMBER',

        currency: 'ILS',

        registeredRevision: 1,

        status: 'CONFIRMED',

        paymentStatus: 'PAID',

        amountDue: '20.00',

        confirmedAt: new Date(),
      },
    });

  const payment =
    await prisma.payment.create({
      data: {
        eventRegistrationId:
          original.id,

        eventRegistrationGeneration: 1,

        method: 'IN_PERSON',

        provider: 'MANUAL',

        status: 'CONFIRMED',

        amount: '20.00',

        currency: 'ILS',

        confirmedAt: new Date(),

        confirmedByAccountId:
          f.admin.account.id,
      },
    });

  const capacityBefore =
    await prisma.$transaction(tx =>
      getEventCapacity(
        tx,

        f.event.id,

        50,
      ),
    );

  expect(
    capacityBefore.confirmedAttendeeCount,
  ).toBe(1);

  const membershipCountBefore =
    await prisma.membership.count({
      where: {
        studentId: student.student.id,
      },
    });

  const collaborator = await createClub();

await grantBoardQualification(
  collaborator.id,
  student.student.id,
);

await approveNewOrganizerCollaboration(
  f,
  collaborator,
);

  const converted =
    await getRegistration(
      f.event.id,

      student.account.id,
    );

  expect(converted).toMatchObject({
    id: original.id,

    generation: 2,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',

    quotedTier: 'ORGANIZER',
  });

  expect(
    converted.amountDue.toFixed(2),
  ).toBe('0.00');

  const preservedPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: payment.id,
      },
    });

  expect(preservedPayment).toMatchObject({
    eventRegistrationId: original.id,

    eventRegistrationGeneration: 1,

    status: 'REFUND_REQUIRED',

    method: 'IN_PERSON',

    confirmedByAccountId:
      f.admin.account.id,
  });

  expect(
    preservedPayment.amount.toFixed(2),
  ).toBe('20.00');

  expect(
    preservedPayment.confirmedAt,
  ).toEqual(payment.confirmedAt);

  const refund =
    await prisma.eventRefund.findUniqueOrThrow({
      where: {
        paymentId: payment.id,
      },
    });

  expect(refund).toMatchObject({
    registrationId: original.id,

    generation: 1,

    reason: 'ORGANIZER_CONVERSION',

    status: 'REQUIRED',

    method: 'IN_PERSON',

    currency: 'ILS',

    completedAt: null,

    completedById: null,
  });

  expect(
    refund.amount.toFixed(2),
  ).toBe('20.00');

  const capacityAfter =
    await prisma.$transaction(tx =>
      getEventCapacity(
        tx,

        f.event.id,

        50,
      ),
    );

  expect(
    capacityAfter.confirmedAttendeeCount,
  ).toBe(0);

  expect(
    capacityAfter.remainingSeats,
  ).toBe(50);

  const history =
    await prisma.eventRegistrationHistory.findFirstOrThrow({
      where: {
        registrationId: original.id,

        generation: 1,

        kind: 'CONVERTED',
      },
    });

  expect(history.snapshot).toMatchObject({
    generation: 1,

    participationType: 'ATTENDEE',

    paymentStatus: 'PAID',

    amount: '20.00',
  });

  await Promise.all([
    new EventEligibilityService(prisma).getStudentEligibility(
      f.event.id,
      f.admin.account.id,
    ),
    new EventEligibilityService(prisma).getStudentEligibility(
      f.event.id,
      f.admin.account.id,
    ),
  ]);

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: payment.id,
      },
    }),
  ).toBe(1);

  expect(
    await prisma.eventRefund.findUniqueOrThrow({
      where: {
        paymentId: payment.id,
      },
    }),
  ).toEqual(refund);

  expect(
    await prisma.membership.count({
      where: {
        studentId: student.student.id,
      },
    }),
  ).toBe(membershipCountBefore + 1);
});


it('permanently invalidates an unresolved online attempt when an attendee becomes an organizer', async () => {
  const f = await submittedFixture();

  await publishEvent(f);

  const student = await createStudent();

  const now = new Date();

  const deadline = new Date(
    now.getTime() + 60 * 60 * 1000,
  );

  const graceEndsAt = new Date(
    deadline.getTime() + 30 * 60 * 1000,
  );

  const original =
    await prisma.eventRegistration.create({
      data: {
        eventId: f.event.id,

        accountId: student.account.id,

        participationType: 'ATTENDEE',

        generation: 1,

        quotedTier: 'NON_MEMBER',

        currency: 'ILS',

        registeredRevision: 1,

        status: 'PENDING_PAYMENT',

        paymentStatus: 'PENDING',

        paymentDeadlineAt: deadline,

        amountDue: '20.00',
      },
    });

  const payment =
    await prisma.payment.create({
      data: {
        eventRegistrationId:
          original.id,

        eventRegistrationGeneration: 1,

        method: 'ONLINE',

        provider: 'SIMULATED',

        status: 'PROCESSING',

        amount: '20.00',

        currency: 'ILS',
      },
    });

  const attempt =
    await prisma.paymentAttempt.create({
      data: {
        paymentId: payment.id,

        provider: 'SIMULATED',

        status: 'PROCESSING',

        idempotencyKey:
          `s9-test-${randomUUID()}`,

        initiatedAt: now,

        nominalDeadlineAt: deadline,

        processingGraceEndsAt: graceEndsAt,
      },
    });

  expect(
    attempt.eventInvalidatedAt,
  ).toBeNull();

 const collaborator = await createClub();

await grantBoardQualification(
  collaborator.id,
  student.student.id,
);

await approveNewOrganizerCollaboration(
  f,
  collaborator,
);

  const organizer =
    await getRegistration(
      f.event.id,

      student.account.id,
    );

  expect(organizer).toMatchObject({
    id: original.id,

    generation: 2,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',
  });

  const invalidated =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attempt.id,
      },
    });

  expect(invalidated).toMatchObject({
    paymentId: payment.id,

    eventRegistrationId:
      original.id,

    eventRegistrationGeneration: 1,

    status: 'PROCESSING',

    eventInvalidationReason:
      'REGISTRATION_TERMINATED',
  });

  expect(
    invalidated.eventInvalidatedAt,
  ).not.toBeNull();

  await new EventEligibilityService(
  prisma,
).getStudentEligibility(
  f.event.id,
  student.account.id,
);

  const repeated =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attempt.id,
      },
    });

  expect(repeated).toEqual(invalidated);

  /*
   * The database must reject an attempt
   * to clear permanent invalidation.
   */
  await expect(
    prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },

      data: {
        eventInvalidatedAt: null,

        eventInvalidationReason: null,
      },
    }),
  ).rejects.toThrow();

  const preserved =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attempt.id,
      },
    });

  expect(preserved).toEqual(invalidated);

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: payment.id,
      },
    }),
  ).toBe(0);

  const currentPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: payment.id,
      },
    });

  expect(currentPayment.status)
    .toBe('PROCESSING');
});

it('deduplicates organizers across clubs and preserves historical qualification after both appointments end', async () => {
  const f = await submittedFixture();

  const collaborator = await createClub();

  const student = await createStudent();

  // Qualify through the primary club before publication.
  const first = await grantBoardQualification(
    f.club.id,
    student.student.id,
  );

  await publishEvent(f);

  const original = await getRegistration(
    f.event.id,
    student.account.id,
  );

  expect(original).toMatchObject({
    generation: 1,
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    organizerClubIds: [f.club.id],
  });

  // Qualify through the new collaborating club.
  const second = await grantBoardQualification(
    collaborator.id,
    student.student.id,
  );

  await approveNewOrganizerCollaboration(
    f,
    collaborator,
  );

  const combined = await getRegistration(
    f.event.id,
    student.account.id,
  );

  expect(combined).toMatchObject({
    id: original.id,
    generation: 1,
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
    organizerClubIds: [
      f.club.id,
      collaborator.id,
    ].sort(),
  });

  expect(combined.eligibilitySnapshot).toMatchObject({
    organizerClubIds: [
      f.club.id,
      collaborator.id,
    ].sort(),

    organizerAppointmentIds: [
      first.appointment.id,
      second.appointment.id,
    ].sort(),

    organizerMembershipIds: [
      first.membership.id,
      second.membership.id,
    ].sort(),
  });

  // There must still be only one registration.
  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,
        accountId: student.account.id,
      },
    }),
  ).toBe(1);

  // End the first qualifying appointment.
  await prisma.boardAppointment.update({
    where: {
      id: first.appointment.id,
    },
    data: {
      endedAt: new Date(),
    },
  });

  const eligibility = new EventEligibilityService(prisma);

  await eligibility.getStudentEligibility(
    f.event.id,
    student.account.id,
  );

  const remaining = await getRegistration(
    f.event.id,
    student.account.id,
  );

  expect(remaining).toEqual(combined);

  // End the second qualifying appointment.
  await prisma.boardAppointment.update({
    where: {
      id: second.appointment.id,
    },
    data: {
      endedAt: new Date(),
    },
  });

  const quote = await eligibility.getStudentEligibility(
    f.event.id,
    student.account.id,
  );

  expect(quote).toMatchObject({
    isOrganizer: true,
    tier: 'ORGANIZER',
    amount: '0.00',
    canRegister: false,
  });

  const after = await getRegistration(
    f.event.id,
    student.account.id,
  );

  expect(after).toEqual(combined);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: original.id,
        kind: 'REVOKED',
      },
    }),
  ).toBe(0);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: original.id,
      },
    }),
  ).toBe(2);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: original.id,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.eventRefund.count({
      where: {
        registrationId: original.id,
      },
    }),
  ).toBe(0);
});


it('does not create organizer participation after a late direct board appointment', async () => {
  const f = await submittedFixture();

  await publishEvent(f);

  const candidate =
    await createCoveredBoardCandidate(
      f.club.id,
    );

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId:
            candidate.account.id,
        },
      },
    }),
  ).toBeNull();

  const boardService =
    createBoardService();

  const result =
    await boardService.create(
      f.club.id,

      {
        studentId:
          candidate.student.id,

        position:
          `Board Member ${suffix()}`,

        startDate:
          boardDateAfter(0),

        endDate:
          boardDateAfter(90),
      },

      f.admin.deanship.id,
    );

  expect(result.outcome)
    .toBe('DIRECT_APPOINTMENT');

 await expectOrdinaryAttendee(
  f.event.id,
  candidate.account.id,
);

  expect(
    await prisma.clubAdminAssignment.count({
      where: {
        accountId: candidate.account.id,

        clubId: f.club.id,

        revokedAt: null,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.membership.findUniqueOrThrow({
      where: {
        id: candidate.membership.id,
      },
    }),
  ).toEqual(candidate.membership);
});


it('does not create organizer participation after rescheduling a board appointment', async () => {
  const f = await submittedFixture();

  await publishEvent(f);

  const candidate =
    await createCoveredBoardCandidate(
      f.club.id,
    );

  const boardService =
    createBoardService();

  const created =
    await boardService.create(
      f.club.id,

      {
        studentId:
          candidate.student.id,

        position:
          `Board Member ${suffix()}`,

        startDate:
          boardDateAfter(5),

        endDate:
          boardDateAfter(90),
      },

      f.admin.deanship.id,
    );

  expect(created.outcome)
    .toBe('DIRECT_APPOINTMENT');

  if (
    created.outcome !== 'DIRECT_APPOINTMENT' ||
    !created.appointment
  ) {
    throw new Error(
      'Expected a direct board appointment.',
    );
  }

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId:
            candidate.account.id,
        },
      },
    }),
  ).toBeNull();

  const updated =
    await boardService.update(
      created.appointment.id,

      {
        startDate:
          boardDateAfter(0),
      },
    );

  expect(
    updated.startDate.toISOString().slice(0, 10),
  ).toBe(
    boardDateAfter(0),
  );

 await expectOrdinaryAttendee(
  f.event.id,
  candidate.account.id,
);
});


it('preserves organizer participation after board appointment termination through the service', async () => {
  const f = await submittedFixture();

  const candidate = await createCoveredBoardCandidate(
    f.club.id,
  );

  const boardService = createBoardService();

  const created = await boardService.create(
    f.club.id,
    {
      studentId: candidate.student.id,
      position: `Board Member ${suffix()}`,
      startDate: boardDateAfter(0),
      endDate: boardDateAfter(90),
    },
    f.admin.deanship.id,
  );

  expect(created.outcome).toBe('DIRECT_APPOINTMENT');

  if (
    created.outcome !== 'DIRECT_APPOINTMENT' ||
    !created.appointment
  ) {
    throw new Error('Expected a direct board appointment.');
  }

  await publishEvent(f);

  const before = await getRegistration(
    f.event.id,
    candidate.account.id,
  );

  expect(before).toMatchObject({
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
  });

  const ended = await boardService.end(
    created.appointment.id,
    boardDateAfter(0),
    f.admin.deanship.id,
  );

  expect(ended.endedAt).not.toBeNull();

  const quote = await new EventEligibilityService(
    prisma,
  ).getStudentEligibility(
    f.event.id,
    candidate.account.id,
  );

  expect(quote).toMatchObject({
    isOrganizer: true,
    tier: 'ORGANIZER',
    amount: '0.00',
    canRegister: false,
  });

  const after = await getRegistration(
    f.event.id,
    candidate.account.id,
  );

  expect(after).toEqual(before);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,
        kind: 'REVOKED',
      },
    }),
  ).toBe(0);

  expect(
    await prisma.membership.findUniqueOrThrow({
      where: {
        id: candidate.membership.id,
      },
    }),
  ).toEqual(candidate.membership);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: before.id,
      },
    }),
  ).toBe(0);
});


it('does not create organizer participation when a board term becomes effective after publication', async () => {
  const f = await submittedFixture();

  const boardMember =
    await addBoardMember(
      f.club.id,

      {
        future: true,
      },
    );

  await publishEvent(f);

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId:
            boardMember.account.id,
        },
      },
    }),
  ).toBeNull();

  /*
   * Simulate reaching the board term boundary
   * without invoking the board mutation hook.
   */
  await prisma.boardAppointment.update({
    where: {
      id: boardMember.appointment.id,
    },

    data: {
      startDate: getLocalBoardDate(
        new Date(),
      ),
    },
  });

  await expectOrdinaryAttendee(
  f.event.id,
  boardMember.account.id,
);

await expectOrdinaryAttendee(
  f.event.id,
  boardMember.account.id,
);
});
it('preserves organizer participation when membership coverage expires after publication', async () => {
  const f = await submittedFixture();

  const boardMember = await addBoardMember(f.club.id);

  await publishEvent(f);

  const before = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  expect(before.status).toBe('CONFIRMED');

  const expiredMembership = await prisma.membership.update({
    where: {
      id: boardMember.membership.id,
    },
    data: {
      expiresAt: new Date(Date.now() - 1000),
    },
  });

  const eligibility = new EventEligibilityService(prisma);

  const quote = await eligibility.getStudentEligibility(
    f.event.id,
    boardMember.account.id,
  );

  expect(quote).toMatchObject({
    isOrganizer: true,
    tier: 'ORGANIZER',
    amount: '0.00',
    canRegister: false,
  });

  const after = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  expect(after).toEqual(before);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,
        kind: 'REVOKED',
      },
    }),
  ).toBe(0);

  expect(
    await prisma.membership.findUniqueOrThrow({
      where: {
        id: boardMember.membership.id,
      },
    }),
  ).toEqual(expiredMembership);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: before.id,
      },
    }),
  ).toBe(0);
});

it('registration retrieval does not modify historical organizer participation', async () => {
  const f = await submittedFixture();

  const boardMember =
    await addBoardMember(
      f.club.id,
    );

  await publishEvent(f);

  const before =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  const startsAt =
    new Date(Date.now() - DAY_MS);

  const endsAt =
    new Date(
      startsAt.getTime() +
      60 * 60 * 1000,
    );

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      startsAt,

      endsAt,

      registrationDeadlineAt:
        new Date(
          startsAt.getTime() -
          DAY_MS,
        ),
    },
  });

  await prisma.boardAppointment.update({
    where: {
      id: boardMember.appointment.id,
    },

    data: {
      endedAt: new Date(),
    },
  });

 await registrationService().findMyRegistrations(
  boardMember.account.id,
  {
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
  },
);

  const after =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  expect(after).toEqual(before);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,

        kind: 'REVOKED',
      },
    }),
  ).toBe(0);
});

it('preserves the active student account and organizer participation after board and membership expiration', async () => {
  const f = await submittedFixture();

  const boardMember = await addBoardMember(f.club.id);

  await publishEvent(f);

  const before = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  expect(before.status).toBe('CONFIRMED');

  await prisma.boardAppointment.update({
    where: {
      id: boardMember.appointment.id,
    },
    data: {
      endedAt: new Date(),
    },
  });

  await prisma.membership.update({
    where: {
      id: boardMember.membership.id,
    },
    data: {
      expiresAt: new Date(Date.now() - 1000),
    },
  });

  const quote = await new EventEligibilityService(
    prisma,
  ).getStudentEligibility(
    f.event.id,
    boardMember.account.id,
  );

  expect(quote).toMatchObject({
    isOrganizer: true,
    tier: 'ORGANIZER',
    amount: '0.00',
    canRegister: false,
  });

  const account = await prisma.account.findUniqueOrThrow({
    where: {
      id: boardMember.account.id,
    },
  });

  expect(account).toMatchObject({
    role: 'STUDENT',
    status: 'ACTIVE',
  });

  const after = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  expect(after).toEqual(before);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,
        kind: 'REVOKED',
      },
    }),
  ).toBe(0);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: before.id,
      },
    }),
  ).toBe(0);
});

it('returns ordinary attendee eligibility for a newly effective board member', async () => {
  const f = await submittedFixture();

  const boardMember =
    await addBoardMember(
      f.club.id,

      {
        future: true,
      },
    );

  await publishEvent(f);

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId:
            boardMember.account.id,
        },
      },
    }),
  ).toBeNull();

  await prisma.boardAppointment.update({
    where: {
      id: boardMember.appointment.id,
    },

    data: {
      startDate: getLocalBoardDate(
        new Date(),
      ),
    },
  });

 await expectOrdinaryAttendee(
  f.event.id,
  boardMember.account.id,
);
});

it('returns stored organizer participation during eligibility retrieval after board qualification ends', async () => {
  const f = await submittedFixture();

  const boardMember = await addBoardMember(f.club.id);

  await publishEvent(f);

  const before = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  await prisma.boardAppointment.update({
    where: {
      id: boardMember.appointment.id,
    },
    data: {
      endedAt: new Date(),
    },
  });

  const eligibility = new EventEligibilityService(prisma);

  const quote = await eligibility.getStudentEligibility(
    f.event.id,
    boardMember.account.id,
  );

  expect(quote).toMatchObject({
    eligible: true,
    isOrganizer: true,
    tier: 'ORGANIZER',
    amount: '0.00',
    canRegister: false,
  });

  const after = await getRegistration(
    f.event.id,
    boardMember.account.id,
  );

  expect(after).toEqual(before);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: before.id,
      },
    }),
  ).toBe(0);
});




it('assigns organizers only to the event being published', async () => {
  const first = await submittedFixture();

  const second = await submittedFixture();

  const boardMember = await addBoardMember(first.club.id);

  await grantBoardQualification(
    second.club.id,
    boardMember.student.id,
  );

  await publishEvent(first);

  const firstRegistration = await getRegistration(
    first.event.id,
    boardMember.account.id,
  );

  expect(firstRegistration).toMatchObject({
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    generation: 1,
  });

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: second.event.id,
      },
    }),
  ).toBe(0);

  await publishEvent(second);

  const secondRegistration = await getRegistration(
    second.event.id,
    boardMember.account.id,
  );

  expect(secondRegistration).toMatchObject({
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    generation: 1,
  });

  expect(
    await getRegistration(
      first.event.id,
      boardMember.account.id,
    ),
  ).toEqual(firstRegistration);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: firstRegistration.id,
      },
    }),
  ).toBe(2);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: secondRegistration.id,
      },
    }),
  ).toBe(2);
});


});

describe('Sprint 9C - Student registration', () => {


  function eventPaymentsService() {
  const lifecycle =
    new EventRegistrationLifecycleService();

  const organizer =
    new EventOrganizerParticipationService(
      lifecycle,
    );

  return new EventPaymentsService(
    prisma,
    new ClubAdminAssignmentsService(prisma),
    lifecycle,
    new EventPaymentConfirmationService(
      lifecycle,
    ),
  );
}

function eventOnlinePaymentServices() {
  const provider =
    new SimulatedPaymentProvider(
      new ConfigService({
        SIMULATED_PAYMENT_WEBHOOK_SECRET:
          'integration-test-only-payment-secret-32-characters',
      }),
    );

  const online =
    new EventOnlinePaymentsService(
      prisma,
      provider,
    );

  const callbacks =
    new PaymentProviderEventsService(
      prisma,
      new ClubEligibilityService(prisma),
      new PaymentConfirmationService(),
      provider,
    );

  return {
    provider,
    online,
    callbacks,
  };
}

function eventPaymentExpirationService() {
  return new EventPaymentExpirationService(
    prisma,
    new EventRegistrationLifecycleService(),
  );
}

async function moveEventPaymentDeadline(
  eventId: string,

  deadline: Date,
) {
  await prisma.event.update({
    where: {
      id: eventId,
    },

    data: {
      registrationDeadlineAt: deadline,
    },
  });

  await prisma.eventRegistration.updateMany({
    where: {
      eventId,

      participationType: 'ATTENDEE',

      status: 'PENDING_PAYMENT',
    },

    data: {
      paymentDeadlineAt: deadline,
    },
  });
}

async function createEventProviderCallback(
  provider: SimulatedPaymentProvider,

  attemptId: string,

  outcome: ProviderPaymentOutcome,

  options: {
    amount?: string;
    occurredAt?: Date;
    failureCode?: string;
  } = {},
) {
  const attempt =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attemptId,
      },

      include: {
        payment: true,
      },
    });

  if (!attempt.providerAttemptRef) {
    throw new Error(
      'Expected a provider attempt reference.',
    );
  }

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  return provider.createSignedEvent({
    providerAttemptRef:
      attempt.providerAttemptRef,

    outcome,

    amount:
      options.amount ??
      attempt.payment.amount.toFixed(2),

    currency:
      attempt.payment.currency,

    occurredAt:
      options.occurredAt ??
      clock[0].now,

    failureCode:
      options.failureCode,
  });
}

async function createPendingCashAttendee(
  eventId: string,
) {
  const student = await createStudent();

  const registration =
    await registrationService().register(
      eventId,
      student.account.id,
    );

  const selected =
    await eventPaymentsService()
      .selectCashPayment(
        student.account.id,
        registration.id,
      );

  return {
    student,
    registration,
    payment: selected.payment,
  };
}

function rosterService() {
  return new EventRosterService(
    prisma,

    new ClubAdminAssignmentsService(prisma),
  );
}


  async function registrationFixture(
    options: {
      isFree?: boolean;

      capacity?: number | null;

      memberFee?: string;

      nonMemberFee?: string;

      registrationOpen?: boolean;
    } = {},
  ) {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        isFree: options.isFree ?? false,

        capacity:
          options.capacity === undefined
            ? 50
            : options.capacity,

        memberFee:
          options.isFree
            ? '0.00'
            : options.memberFee ?? '10.00',

        nonMemberFee:
          options.isFree
            ? '0.00'
            : options.nonMemberFee ?? '20.00',

        registrationOpen:
          options.registrationOpen ?? true,
      },
    });

    return f;
  }

  async function addActiveMembership(
    clubId: string,

    studentId: string,
  ) {
    return prisma.membership.create({
      data: {
        clubId,

        studentId,

        activatedAt:
          new Date(Date.now() - DAY_MS),

        expiresAt:
          new Date(Date.now() + 300 * DAY_MS),
      },
    });
  }

  async function confirmedAttendeeCount(
    eventId: string,
  ) {
    return prisma.eventRegistration.count({
      where: {
        eventId,

        participationType: 'ATTENDEE',

        status: 'CONFIRMED',
      },
    });
  }
describe('Sprint 9D - Event payment concurrency', () => {
  it('allows only one free cash or online attendee to claim the final seat concurrently', async () => {
    const f = await registrationFixture({
      capacity: 1,
      memberFee: '0.00',
      nonMemberFee: '20.00',
    });

    const cashAttendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    const onlineStudent =
      await createStudent();

    const freeStudent =
      await createStudent();

    await addActiveMembership(
      f.club.id,
      freeStudent.student.id,
    );

    const registrations =
      registrationService();

    const payments =
      eventPaymentsService();

    const onlineRegistration =
      await registrations.register(
        f.event.id,
        onlineStudent.account.id,
      );

    const {
      online,
      provider,
      callbacks,
    } = eventOnlinePaymentServices();

    const initiated =
      await online.initiateOnlinePayment(
        onlineStudent.account.id,
        onlineRegistration.id,
      );

    const signed =
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      );

    const results =
      await Promise.allSettled([
        registrations.register(
          f.event.id,
          freeStudent.account.id,
        ),

        payments.confirmCashPayment(
          f.admin.account.id,
          f.event.id,
          cashAttendee.payment.id,
        ),

        callbacks.processSignedEvent(
          signed,
        ),
      ]);

    expect(
      await confirmedAttendeeCount(
        f.event.id,
      ),
    ).toBe(1);

    const confirmed =
      await prisma.eventRegistration.findMany({
        where: {
          eventId: f.event.id,

          participationType: 'ATTENDEE',

          status: 'CONFIRMED',
        },
      });

    expect(confirmed)
      .toHaveLength(1);

    const winner = confirmed[0];

    expect([
      cashAttendee.student.account.id,
      onlineStudent.account.id,
      freeStudent.account.id,
    ]).toContain(winner.accountId);

    const cashPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: cashAttendee.payment.id,
        },
      });

    const onlinePayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: initiated.paymentId,
        },
      });

    if (
      winner.accountId ===
      cashAttendee.student.account.id
    ) {
      expect(cashPayment.status)
        .toBe('CONFIRMED');

      expect(results[1].status)
        .toBe('fulfilled');
    } else {
      expect(cashPayment.status)
        .not.toBe('CONFIRMED');

      expect(results[1].status)
        .toBe('rejected');

      const cashRegistration =
        await prisma.eventRegistration
          .findUniqueOrThrow({
            where: {
              id: cashAttendee.registration.id,
            },
          });

      expect(cashRegistration).toMatchObject({
        status: 'CANCELLED',
        endReason: 'CAPACITY_FILLED',
      });
    }

    if (
      winner.accountId ===
      onlineStudent.account.id
    ) {
      expect(onlinePayment.status)
        .toBe('CONFIRMED');

      expect(
        await prisma.eventRefund.count({
          where: {
            paymentId: initiated.paymentId,
          },
        }),
      ).toBe(0);
    } else {
      expect(onlinePayment.status)
        .toBe('REFUND_REQUIRED');

      const refund =
        await prisma.eventRefund
          .findUniqueOrThrow({
            where: {
              paymentId: initiated.paymentId,
            },
          });

      expect(refund).toMatchObject({
        status: 'REQUIRED',
        reason: 'CAPACITY',
      });

      expect(refund.amount.toFixed(2))
        .toBe('20.00');
    }

    expect(results[2].status)
      .toBe('fulfilled');

    if (
      winner.accountId ===
      freeStudent.account.id
    ) {
      expect(winner.paymentStatus)
        .toBe('NOT_REQUIRED');

      expect(winner.amountDue.isZero())
        .toBe(true);

      expect(results[0].status)
        .toBe('fulfilled');

      expect(
        await prisma.payment.count({
          where: {
            eventRegistrationId: winner.id,
          },
        }),
      ).toBe(0);
    } else {
      expect(results[0].status)
        .toBe('rejected');
    }

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId: winner.id,
          generation: winner.generation,
          kind: 'CONFIRMED',
        },
      }),
    ).toBe(1);
  });
});

it('allows only one of two concurrent successful online payments to claim the final seat and refunds the other', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const firstStudent =
    await createStudent();

  const secondStudent =
    await createStudent();

  const registrations =
    registrationService();

  const firstRegistration =
    await registrations.register(
      f.event.id,
      firstStudent.account.id,
    );

  const secondRegistration =
    await registrations.register(
      f.event.id,
      secondStudent.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const first =
    await online.initiateOnlinePayment(
      firstStudent.account.id,
      firstRegistration.id,
    );

  const second =
    await online.initiateOnlinePayment(
      secondStudent.account.id,
      secondRegistration.id,
    );

  const firstCallback =
    await createEventProviderCallback(
      provider,
      first.attemptId,
      'SUCCEEDED',
    );

  const secondCallback =
    await createEventProviderCallback(
      provider,
      second.attemptId,
      'SUCCEEDED',
    );

  const results = await Promise.all([
    callbacks.processSignedEvent(
      firstCallback,
    ),

    callbacks.processSignedEvent(
      secondCallback,
    ),
  ]);

  expect(
    results.filter(
      result =>
        result.eventStatus === 'APPLIED',
    ),
  ).toHaveLength(1);

  expect(
    results.filter(
      result =>
        result.eventStatus ===
          'RECONCILIATION_REQUIRED',
    ),
  ).toHaveLength(1);

  const payments =
    await prisma.payment.findMany({
      where: {
        id: {
          in: [
            first.paymentId,
            second.paymentId,
          ],
        },
      },
    });

  const winner =
    payments.find(
      payment =>
        payment.status === 'CONFIRMED',
    );

  const loser =
    payments.find(
      payment =>
        payment.status === 'REFUND_REQUIRED',
    );

  expect(winner).toBeDefined();

  expect(loser).toBeDefined();

  expect(winner!.confirmedAt)
    .not.toBeNull();

  expect(loser!.confirmedAt)
    .toBeNull();

  const refund =
    await prisma.eventRefund
      .findUniqueOrThrow({
        where: {
          paymentId: loser!.id,
        },
      });

  expect(refund).toMatchObject({
    status: 'REQUIRED',
    reason: 'CAPACITY',
  });

  expect(refund.amount.toFixed(2))
    .toBe('20.00');

  const winningRegistration =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: winner!.eventRegistrationId!,
        },
      });

  const losingRegistration =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: loser!.eventRegistrationId!,
        },
      });

  expect(winningRegistration).toMatchObject({
    status: 'CONFIRMED',
    paymentStatus: 'PAID',
  });

  expect(losingRegistration).toMatchObject({
    status: 'CANCELLED',
    endReason: 'CAPACITY_FILLED',
  });

  await Promise.all([
    callbacks.processSignedEvent(
      firstCallback,
    ),

    callbacks.processSignedEvent(
      secondCallback,
    ),
  ]);

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: {
          in: [
            first.paymentId,
            second.paymentId,
          ],
        },
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);
});


it('processes concurrent identical provider callbacks exactly once', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const student =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const signed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  const results =
    await Promise.all([
      callbacks.processSignedEvent(signed),
      callbacks.processSignedEvent(signed),
      callbacks.processSignedEvent(signed),
    ]);

  expect(
    results.filter(
      result => !result.duplicate,
    ),
  ).toHaveLength(1);

  expect(
    results.filter(
      result => result.duplicate,
    ),
  ).toHaveLength(2);

  for (const result of results) {
    expect(result.eventStatus)
      .toBe('APPLIED');
  }

  expect(
    await prisma.paymentProviderEvent.count({
      where: {
        paymentAttemptId:
          initiated.attemptId,
      },
    }),
  ).toBe(1);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          registration.id,

        generation:
          registration.generation,

        kind: 'CONFIRMED',
      },
    }),
  ).toBe(1);

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId:
          initiated.paymentId,
      },
    }),
  ).toBe(0);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);
});





  describe('Sprint 9D - Event payment expiration', () => {
it('executes bulk expiration against PostgreSQL and preserves future registrations', async () => {
  const dueEvent =
    await registrationFixture();

  const futureEvent =
    await registrationFixture();

  const due =
    await createPendingCashAttendee(
      dueEvent.event.id,
    );

  const future =
    await createPendingCashAttendee(
      futureEvent.event.id,
    );

  await moveEventPaymentDeadline(
    dueEvent.event.id,
    new Date('2000-01-01T00:00:00Z'),
  );

  const expiration =
    eventPaymentExpirationService();

  const expiredCount =
    await expiration.expireDueRegistrations(
      100,
    );

  expect(expiredCount)
    .toBeGreaterThanOrEqual(1);

  const dueRegistration =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: due.registration.id,
        },
      });

  expect(dueRegistration).toMatchObject({
    status: 'EXPIRED',

    paymentStatus: 'FAILED',

    endReason:
      'PAYMENT_DEADLINE_EXPIRED',
  });

  const duePayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: due.payment.id,
      },
    });

  expect(duePayment.status)
    .toBe('EXPIRED');

  const futureRegistration =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: future.registration.id,
        },
      });

  expect(futureRegistration).toMatchObject({
    status: 'PENDING_PAYMENT',

    paymentStatus: 'PENDING',
  });

  const futurePayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: future.payment.id,
      },
    });

  expect(futurePayment.status)
    .toBe('AWAITING_CASH');

  await expiration.expireDueRegistrations(
    100,
  );

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          due.registration.id,

        generation:
          due.registration.generation,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);
});

it('does not restore an invalidated online payment attempt when organizer conversion reopens capacity', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const cashAttendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  const student =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  await eventPaymentsService()
    .confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      cashAttendee.payment.id,
    );

  const invalidated =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(invalidated.eventInvalidatedAt)
    .not.toBeNull();

  expect(invalidated.eventInvalidationReason)
    .toBe('CAPACITY_FILLED');

  await convertAttendeeThroughCollaboration(
  f,
  cashAttendee.student.student.id,
);

  await registrationService()
    .findOwnRegistration(
      cashAttendee.registration.id,
      cashAttendee.student.account.id,
    );

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);

  const reopened =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(reopened.eventInvalidatedAt)
    .toEqual(
      invalidated.eventInvalidatedAt,
    );

  await expect(
    online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code: 'PAYMENT_ALREADY_PROCESSING',
    },
  });

  const result =
    await callbacks.processSignedEvent(
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      ),
    );

  expect(result).toMatchObject({
    eventStatus:
      'RECONCILIATION_REQUIRED',

    refundRequired: true,

    attemptStatus:
      'LATE_SUCCESS_REFUND_REQUIRED',
  });

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'CANCELLED',

    endReason: 'CAPACITY_FILLED',
  });

  const refund =
    await prisma.eventRefund
      .findUniqueOrThrow({
        where: {
          paymentId:
            initiated.paymentId,
        },
      });

  expect(refund).toMatchObject({
    status: 'REQUIRED',

    reason: 'CAPACITY',
  });

  expect(refund.amount.toFixed(2))
    .toBe('20.00');

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});


it('rejects attendance fulfillment after the event starts even when the expiration job has not executed', async () => {
  const f = await registrationFixture();

  const student =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const now = clock[0].now;

  const startsAt =
    new Date(
      now.getTime() - 60_000,
    );

  const nominalDeadline =
    new Date(
      startsAt.getTime() - 60_000,
    );

  const initiatedAt =
    new Date(
      nominalDeadline.getTime() - 60_000,
    );

  await moveEventPaymentDeadline(
    f.event.id,
    nominalDeadline,
  );

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      startsAt,
    },
  });

  await prisma.paymentAttempt.update({
    where: {
      id: initiated.attemptId,
    },

    data: {
      initiatedAt,

      nominalDeadlineAt:
        nominalDeadline,

      processingGraceEndsAt:
        startsAt,
    },
  });

  const result =
    await callbacks.processSignedEvent(
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      ),
    );

  expect(result).toMatchObject({
    eventStatus:
      'RECONCILIATION_REQUIRED',

    refundRequired: true,

    attemptStatus:
      'LATE_SUCCESS_REFUND_REQUIRED',
  });

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

 expect(stored).toMatchObject({
  status: 'EXPIRED',

  paymentStatus: 'FAILED',

  endReason:
    'PAYMENT_DEADLINE_EXPIRED',
});

  const payment =
    await prisma.payment
      .findUniqueOrThrow({
        where: {
          id: initiated.paymentId,
        },
      });

  expect(payment).toMatchObject({
    status: 'REFUND_REQUIRED',

    confirmedAt: null,
  });

  const refund =
    await prisma.eventRefund
      .findUniqueOrThrow({
        where: {
          paymentId:
            initiated.paymentId,
        },
      });

  expect(refund).toMatchObject({
    reason: 'LATE_CAPTURE',

    status: 'REQUIRED',
  });

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);

  await eventPaymentExpirationService()
    .expireRegistration(
      registration.id,
    );

  const finalRegistration =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(finalRegistration).toMatchObject({
    status: 'EXPIRED',

    endReason:
      'PAYMENT_DEADLINE_EXPIRED',
  });

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId:
          initiated.paymentId,
      },
    }),
  ).toBe(1);
});


  it('expires unpaid and pending cash registrations exactly once while preserving confirmed participation', async () => {
    const f = await registrationFixture({
      capacity: 5,
    });

    const unpaidStudent =
      await createStudent();

    const unpaid =
      await registrationService().register(
        f.event.id,
        unpaidStudent.account.id,
      );

    const pendingCash =
      await createPendingCashAttendee(
        f.event.id,
      );

    const confirmedCash =
      await createPendingCashAttendee(
        f.event.id,
      );

    await eventPaymentsService()
      .confirmCashPayment(
        f.admin.account.id,
        f.event.id,
        confirmedCash.payment.id,
      );

    await moveEventPaymentDeadline(
      f.event.id,
      new Date(Date.now() - 60_000),
    );

    const expiration =
      eventPaymentExpirationService();

    expect(
      await expiration.expireRegistration(
        unpaid.id,
      ),
    ).toBe(true);

    expect(
      await expiration.expireRegistration(
        pendingCash.registration.id,
      ),
    ).toBe(true);

    for (const registrationId of [
      unpaid.id,
      pendingCash.registration.id,
    ]) {
      expect(
        await expiration.expireRegistration(
          registrationId,
        ),
      ).toBe(false);

      const stored =
        await prisma.eventRegistration
          .findUniqueOrThrow({
            where: {
              id: registrationId,
            },
          });

      expect(stored).toMatchObject({
        status: 'EXPIRED',

        paymentStatus: 'FAILED',

        endReason:
          'PAYMENT_DEADLINE_EXPIRED',
      });

      expect(
        await prisma.eventRegistrationHistory.count({
          where: {
            registrationId,

            generation:
              stored.generation,

            kind: 'EXPIRED',
          },
        }),
      ).toBe(1);
    }

    const cashPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: pendingCash.payment.id,
        },
      });

    expect(cashPayment).toMatchObject({
      status: 'EXPIRED',
      confirmedAt: null,
    });

    expect(
      await expiration.expireRegistration(
        confirmedCash.registration.id,
      ),
    ).toBe(false);

    const confirmed =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: confirmedCash.registration.id,
          },
        });

    expect(confirmed).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });

    expect(
      await confirmedAttendeeCount(
        f.event.id,
      ),
    ).toBe(1);

    const organizer =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            eventId_accountId: {
              eventId: f.event.id,
              accountId: f.admin.account.id,
            },
          },
        });

    expect(
      await expiration.expireRegistration(
        organizer.id,
      ),
    ).toBe(false);

    expect(organizer).toMatchObject({
      participationType: 'ORGANIZER',
      status: 'CONFIRMED',
    });
  });

  it('does not expire a pending registration before its nominal payment deadline', async () => {
    const f = await registrationFixture();

    const attendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    const expiration =
      eventPaymentExpirationService();

    expect(
      await expiration.expireRegistration(
        attendee.registration.id,
      ),
    ).toBe(false);

    const stored =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: attendee.registration.id,
          },
        });

    expect(stored).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
    });

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: attendee.payment.id,
        },
      });

    expect(payment.status)
      .toBe('AWAITING_CASH');
  });

  it('expires a registration after definitive online failure while preserving failed payment evidence', async () => {
    const f = await registrationFixture();

    const student = await createStudent();

    const registration =
      await registrationService().register(
        f.event.id,
        student.account.id,
      );

    const {
      online,
      provider,
      callbacks,
    } = eventOnlinePaymentServices();

    const initiated =
      await online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      );

    await callbacks.processSignedEvent(
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'FAILED',
      ),
    );

    await moveEventPaymentDeadline(
      f.event.id,
      new Date(Date.now() - 60_000),
    );

    expect(
      await eventPaymentExpirationService()
        .expireRegistration(
          registration.id,
        ),
    ).toBe(true);

    const stored =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: registration.id,
          },
        });

    expect(stored).toMatchObject({
      status: 'EXPIRED',
      paymentStatus: 'FAILED',
      endReason:
        'PAYMENT_DEADLINE_EXPIRED',
    });

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: initiated.paymentId,
        },
      });

    const attempt =
      await prisma.paymentAttempt
        .findUniqueOrThrow({
          where: {
            id: initiated.attemptId,
          },
        });

    expect(payment.status)
      .toBe('FAILED');

    expect(attempt.status)
      .toBe('FAILED');

    expect(attempt.resolvedAt)
      .not.toBeNull();

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          paymentAttemptId:
            initiated.attemptId,
        },
      }),
    ).toBe(1);

    expect(
      await confirmedAttendeeCount(
        f.event.id,
      ),
    ).toBe(0);
  });


it('preserves a qualifying online attempt after the nominal deadline and confirms it during grace', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const now = clock[0].now;

  const nominalDeadline =
    new Date(
      now.getTime() - 60_000,
    );

  const initiatedAt =
    new Date(
      nominalDeadline.getTime() - 60_000,
    );

  const graceEndsAt =
    new Date(
      nominalDeadline.getTime() +
        30 * 60_000,
    );

  await moveEventPaymentDeadline(
    f.event.id,
    nominalDeadline,
  );

  await prisma.paymentAttempt.update({
    where: {
      id: initiated.attemptId,
    },

    data: {
      initiatedAt,

      nominalDeadlineAt:
        nominalDeadline,

      processingGraceEndsAt:
        graceEndsAt,
    },
  });

  expect(
    await eventPaymentExpirationService()
      .expireRegistration(
        registration.id,
      ),
  ).toBe(false);

  const result =
    await callbacks.processSignedEvent(
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      ),
    );

  expect(result).toMatchObject({
    eventStatus: 'APPLIED',
    registrationStatus: 'CONFIRMED',
    paymentStatus: 'CONFIRMED',
    attemptStatus: 'SUCCEEDED',
  });

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);
});

it('expires an online attempt after grace and records a refund without restoring attendance when a late capture arrives', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const now = clock[0].now;

  const nominalDeadline =
    new Date(
      now.getTime() - 31 * 60_000,
    );

  const initiatedAt =
    new Date(
      nominalDeadline.getTime() - 60_000,
    );

  const graceEndsAt =
    new Date(
      nominalDeadline.getTime() +
        30 * 60_000,
    );

  await moveEventPaymentDeadline(
    f.event.id,
    nominalDeadline,
  );

  await prisma.paymentAttempt.update({
    where: {
      id: initiated.attemptId,
    },

    data: {
      initiatedAt,

      nominalDeadlineAt:
        nominalDeadline,

      processingGraceEndsAt:
        graceEndsAt,
    },
  });

  const expiration =
    eventPaymentExpirationService();

  expect(
    await expiration.expireRegistration(
      registration.id,
    ),
  ).toBe(true);

  expect(
    await expiration.expireRegistration(
      registration.id,
    ),
  ).toBe(false);

  const expiredAttempt =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(expiredAttempt.status)
    .toBe('EXPIRED');

  const expiredPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: initiated.paymentId,
      },
    });

  expect(expiredPayment.status)
    .toBe('EXPIRED');

  const callback =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  const result =
    await callbacks.processSignedEvent(
      callback,
    );

  expect(result).toMatchObject({
    eventStatus:
      'RECONCILIATION_REQUIRED',

    refundRequired: true,

    attemptStatus:
      'LATE_SUCCESS_REFUND_REQUIRED',
  });

  await callbacks.processSignedEvent(
    callback,
  );

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'EXPIRED',
    paymentStatus: 'FAILED',
    endReason:
      'PAYMENT_DEADLINE_EXPIRED',
  });

  const refunds =
    await prisma.eventRefund.findMany({
      where: {
        paymentId: initiated.paymentId,
      },
    });

  expect(refunds).toHaveLength(1);

  expect(refunds[0]).toMatchObject({
    status: 'REQUIRED',
    reason: 'LATE_CAPTURE',
    generation: registration.generation,
  });

  expect(refunds[0].amount.toFixed(2))
    .toBe('20.00');

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          registration.id,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);
});

it('reconciles a timed-out simulated event payment through a verified failure callback and permits retry', async () => {
  const f = await registrationFixture();

  const student =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const first =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  await prisma.paymentAttempt.update({
    where: {
      id: first.attemptId,
    },

    data: {
      initiatedAt: new Date(
        clock[0].now.getTime() -
          180_000,
      ),
    },
  });

  const timeout =
    new SimulatedPaymentTimeoutService(
      prisma,

      new ConfigService({
        NODE_ENV: 'test',

        ENABLE_PAYMENT_SIMULATION:
          'true',

        ENABLE_AUTOMATIC_PAYMENT_SIMULATION:
          'true',
      }),

      provider,

      callbacks,
    );

  await timeout.reconcileTimedOutAttempts(
    crypto.randomUUID(),
  );

  const unaffected =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: first.attemptId,
        },
      });

  expect(unaffected.status)
    .toBe('PROCESSING');

 console.time('First global timeout reconciliation');

await timeout.reconcileTimedOutAttempts(
  undefined,
  registration.id,
);

console.timeEnd('First global timeout reconciliation');

  const attempt =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: first.attemptId,
        },
      });

  expect(attempt).toMatchObject({
    status: 'FAILED',

    failureCode:
      'SIMULATED_PAYMENT_TIMEOUT',
  });

  expect(attempt.resolvedAt)
    .not.toBeNull();

  const payment =
    await prisma.payment
      .findUniqueOrThrow({
        where: {
          id: first.paymentId,
        },
      });

  expect(payment.status)
    .toBe('FAILED');

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'PENDING_PAYMENT',

    paymentStatus: 'FAILED',
  });

  expect(
    await prisma.paymentProviderEvent.count({
      where: {
        paymentAttemptId:
          first.attemptId,

        outcome: 'FAILED',
      },
    }),
  ).toBe(1);

  console.time('Second global timeout reconciliation');

await timeout.reconcileTimedOutAttempts(
  undefined,
  registration.id,
);

console.timeEnd('Second global timeout reconciliation');

  expect(
    await prisma.paymentProviderEvent.count({
      where: {
        paymentAttemptId:
          first.attemptId,
      },
    }),
  ).toBe(1);

  const retry =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  expect(retry.paymentId)
    .not.toBe(first.paymentId);

  expect(retry.attemptId)
    .not.toBe(first.attemptId);

  expect(retry.payment.amount)
    .toBe(first.payment.amount);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});

it('reconciles expired cash registration when the owner retrieves payment history without waiting for the scheduler', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  await moveEventPaymentDeadline(
    f.event.id,

    new Date(Date.now() - 60_000),
  );

  const before =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: attendee.registration.id,
        },
      });

  expect(before.status)
    .toBe('PENDING_PAYMENT');

  const payments =
    eventPaymentsService();

  const history =
    await payments.getPaymentHistory(
      attendee.student.account.id,

      attendee.registration.id,
    );

  expect(history).toMatchObject({
    registrationStatus: 'EXPIRED',

    paymentStatus: 'FAILED',
  });

  expect(history.payments).toEqual([
    expect.objectContaining({
      id: attendee.payment.id,

      status: 'EXPIRED',

      confirmedAt: null,
    }),
  ]);

  await payments.getPaymentHistory(
    attendee.student.account.id,

    attendee.registration.id,
  );

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          attendee.registration.id,

        generation:
          attendee.registration.generation,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});

it('does not allow an unrelated account to trigger expiration through payment history retrieval', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  const outsider =
    await createStudent();

  await moveEventPaymentDeadline(
    f.event.id,

    new Date(Date.now() - 60_000),
  );

  await expect(
    eventPaymentsService()
      .getPaymentHistory(
        outsider.account.id,

        attendee.registration.id,
      ),
  ).rejects.toMatchObject({
    status: 404,
  });

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: attendee.registration.id,
        },
      });

  expect(stored.status)
    .toBe('PENDING_PAYMENT');

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(payment.status)
    .toBe('AWAITING_CASH');

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          attendee.registration.id,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(0);
});

it('reconciles expired participation when the owner retrieves registration details', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  await moveEventPaymentDeadline(
    f.event.id,

    new Date(Date.now() - 60_000),
  );

  const details =
    await registrationService()
      .findOwnRegistration(
        attendee.registration.id,

        attendee.student.account.id,
      );

  expect(details).toMatchObject({
    id: attendee.registration.id,

    status: 'EXPIRED',

    paymentStatus: 'FAILED',

    endReason:
      'PAYMENT_DEADLINE_EXPIRED',

    canPay: false,

    canCancel: false,

    canRequestWithdrawal: false,
  });

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(payment.status)
    .toBe('EXPIRED');

  await registrationService()
    .findOwnRegistration(
      attendee.registration.id,

      attendee.student.account.id,
    );

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          attendee.registration.id,

        generation:
          attendee.registration.generation,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);
});

it('reconciles due registrations before applying student registration status filters and pagination', async () => {
  const dueEvent =
    await registrationFixture();

  const futureEvent =
    await registrationFixture();

  const student =
    await createStudent();

  const service =
    registrationService();

  const due =
    await service.register(
      dueEvent.event.id,

      student.account.id,
    );

  const future =
    await service.register(
      futureEvent.event.id,

      student.account.id,
    );

  await moveEventPaymentDeadline(
    dueEvent.event.id,

    new Date(Date.now() - 60_000),
  );

  const expired =
    await service.findMyRegistrations(
      student.account.id,

      {
        status: 'EXPIRED',

        page: 1,

        limit: 10,
      },
    );

  expect(expired).toHaveLength(1);

  expect(expired[0]).toMatchObject({
    id: due.id,

    status: 'EXPIRED',

    paymentStatus: 'FAILED',

    canPay: false,
  });

  const pending =
    await service.findMyRegistrations(
      student.account.id,

      {
        status: 'PENDING_PAYMENT',

        page: 1,

        limit: 10,
      },
    );

  expect(pending).toHaveLength(1);

  expect(pending[0]).toMatchObject({
    id: future.id,

    status: 'PENDING_PAYMENT',

    paymentStatus: 'PENDING',
  });

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: due.id,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);
});

it('preserves a qualifying online payment during grace when retrieving registration details and lists', async () => {
  const f = await registrationFixture();

  const student =
    await createStudent();

  const registrations =
    registrationService();

  const registration =
    await registrations.register(
      f.event.id,

      student.account.id,
    );

  const { online } =
    eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,

      registration.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const nominalDeadline =
    new Date(
      clock[0].now.getTime() - 60_000,
    );

  await moveEventPaymentDeadline(
    f.event.id,

    nominalDeadline,
  );

  await prisma.paymentAttempt.update({
    where: {
      id: initiated.attemptId,
    },

    data: {
      initiatedAt: new Date(
        nominalDeadline.getTime() - 60_000,
      ),

      nominalDeadlineAt:
        nominalDeadline,

      processingGraceEndsAt: new Date(
        nominalDeadline.getTime() +
          30 * 60_000,
      ),
    },
  });

  const details =
    await registrations.findOwnRegistration(
      registration.id,

      student.account.id,
    );

  expect(details).toMatchObject({
    status: 'PENDING_PAYMENT',

    paymentStatus: 'PENDING',

    canPay: false,

    canCancel: false,
  });

  const pending =
    await registrations.findMyRegistrations(
      student.account.id,

      {
        status: 'PENDING_PAYMENT',
      },
    );

  expect(pending).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: registration.id,

        status: 'PENDING_PAYMENT',
      }),
    ]),
  );

  const attempt =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(attempt.status)
    .toBe('PROCESSING');

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          registration.id,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(0);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});

it('uses an earlier approved event deadline when initiating a new online payment', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const earlierDeadline = new Date(
    clock[0].now.getTime() + 60_000,
  );

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(
    stored.paymentDeadlineAt!.getTime(),
  ).toBeGreaterThan(
    earlierDeadline.getTime(),
  );

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      registrationDeadlineAt:
        earlierDeadline,
    },
  });

  const { online } =
    eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const attempt =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(attempt.nominalDeadlineAt)
    .toEqual(earlierDeadline);

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  expect(
    attempt.processingGraceEndsAt.getTime(),
  ).toBe(
    Math.min(
      earlierDeadline.getTime() +
        30 * 60_000,

      event.startsAt!.getTime(),
    ),
  );
});

it('immediately expires a registration when definitive online failure arrives after the nominal deadline', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const nominalDeadline = new Date(
    clock[0].now.getTime() - 60_000,
  );

  await moveEventPaymentDeadline(
    f.event.id,
    nominalDeadline,
  );

  await prisma.paymentAttempt.update({
    where: {
      id: initiated.attemptId,
    },

    data: {
      initiatedAt: new Date(
        nominalDeadline.getTime() -
          60_000,
      ),

      nominalDeadlineAt:
        nominalDeadline,

      processingGraceEndsAt: new Date(
        nominalDeadline.getTime() +
          30 * 60_000,
      ),
    },
  });

  const signed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'FAILED',
    );

  await callbacks.processSignedEvent(
    signed,
  );

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'EXPIRED',

    paymentStatus: 'FAILED',

    endReason:
      'PAYMENT_DEADLINE_EXPIRED',
  });

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: initiated.paymentId,
      },
    });

  expect(payment.status)
    .toBe('FAILED');

  await callbacks.processSignedEvent(
    signed,
  );

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          registration.id,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});

it('reconciles an expired pending payment during repeated registration without creating a new generation', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  await moveEventPaymentDeadline(
    f.event.id,

    new Date(Date.now() - 60_000),
  );

  const repeated =
    await registrationService().register(
      f.event.id,

      attendee.student.account.id,
    );

  expect(repeated).toMatchObject({
    id: attendee.registration.id,

    generation:
      attendee.registration.generation,

    status: 'EXPIRED',

    paymentStatus: 'FAILED',

    canPay: false,
  });

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(payment.status)
    .toBe('EXPIRED');

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          attendee.registration.id,

        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});





});

  describe('Sprint 9D - Event online payments', () => {
  it('initiates one online payment concurrently using the frozen quote without reserving a seat', async () => {
    const f = await registrationFixture({
      capacity: 1,
    });

    const student = await createStudent();

    const registration =
      await registrationService().register(
        f.event.id,
        student.account.id,
      );

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        nonMemberFee: '35.00',
      },
    });

    const { online } =
      eventOnlinePaymentServices();

    const results = await Promise.all([
      online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      ),

      online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      ),
    ]);

    expect(results[0].paymentId)
      .toBe(results[1].paymentId);

    expect(results[0].attemptId)
      .toBe(results[1].attemptId);

    expect(
      results.filter(
        result => !result.existingAttempt,
      ),
    ).toHaveLength(1);

    expect(results[0].payment)
      .toMatchObject({
        method: 'ONLINE',
        provider: 'SIMULATED',
        status: 'PROCESSING',
        amount: '20.00',
        currency: 'ILS',
      });

    expect(
      await prisma.payment.count({
        where: {
          eventRegistrationId:
            registration.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.paymentAttempt.count({
        where: {
          paymentId:
            results[0].paymentId,
        },
      }),
    ).toBe(1);

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(0);

    const stored =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: registration.id,
          },
        });

    expect(stored).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
    });
  });

  it('confirms a verified successful payment exactly once without creating a membership', async () => {
    const f = await registrationFixture({
      capacity: 1,
    });

    const student = await createStudent();

    const registration =
      await registrationService().register(
        f.event.id,
        student.account.id,
      );

    const {
      online,
      provider,
      callbacks,
    } = eventOnlinePaymentServices();

    const initiated =
      await online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      );

    const membershipsBefore =
      await prisma.membership.count({
        where: {
          studentId: student.student.id,
        },
      });

    const signed =
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      );

    const first =
      await callbacks.processSignedEvent(
        signed,
      );

    expect(first).toMatchObject({
      duplicate: false,
      eventStatus: 'APPLIED',
      registrationStatus: 'CONFIRMED',
      paymentStatus: 'CONFIRMED',
      attemptStatus: 'SUCCEEDED',
    });

    const repeated =
      await callbacks.processSignedEvent(
        signed,
      );

    expect(repeated).toMatchObject({
      duplicate: true,
      eventStatus: 'APPLIED',
      attemptStatus: 'SUCCEEDED',
    });

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: initiated.paymentId,
        },
      });

    const stored =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: registration.id,
          },
        });

    expect(payment).toMatchObject({
      status: 'CONFIRMED',
      confirmedByAccountId: null,
    });

    expect(stored).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });

    expect(payment.confirmedAt)
      .not.toBeNull();

    expect(stored.confirmedAt)
      .toEqual(payment.confirmedAt);

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(1);

    expect(
      await prisma.membership.count({
        where: {
          studentId: student.student.id,
        },
      }),
    ).toBe(membershipsBefore);

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId: registration.id,
          kind: 'CONFIRMED',
          generation: registration.generation,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          paymentAttemptId:
            initiated.attemptId,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.eventRefund.count({
        where: {
          paymentId: initiated.paymentId,
        },
      }),
    ).toBe(0);
  });

  it('rejects invalid signatures and incorrect amounts without confirming attendance', async () => {
    const f = await registrationFixture();

    const student = await createStudent();

    const registration =
      await registrationService().register(
        f.event.id,
        student.account.id,
      );

    const {
      online,
      provider,
      callbacks,
    } = eventOnlinePaymentServices();

    const initiated =
      await online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      );

    const valid =
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      );

    await expect(
      callbacks.processSignedEvent({
        ...valid,
        signature: 'invalid-signature',
      }),
    ).rejects.toMatchObject({
      status: 401,
    });

    const incorrectAmount =
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
        {
          amount: '1.00',
        },
      );

    await expect(
      callbacks.processSignedEvent(
        incorrectAmount,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'PAYMENT_AMOUNT_MISMATCH',
      },
    });

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(0);

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: initiated.paymentId,
        },
      });

    expect(payment).toMatchObject({
      status: 'PROCESSING',
      confirmedAt: null,
    });

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          paymentAttemptId:
            initiated.attemptId,
        },
      }),
    ).toBe(0);
  });

  it('creates a separate payment on definitive failure retry and preserves the original quote', async () => {
    const f = await registrationFixture();

    const student = await createStudent();

    const registration =
      await registrationService().register(
        f.event.id,
        student.account.id,
      );

    const {
      online,
      provider,
      callbacks,
    } = eventOnlinePaymentServices();

    const first =
      await online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      );

    const failed =
      await createEventProviderCallback(
        provider,
        first.attemptId,
        'FAILED',
        {
          failureCode: 'SIMULATED_DECLINE',
        },
      );

    await callbacks.processSignedEvent(
      failed,
    );

    const failedRegistration =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: registration.id,
          },
        });

    expect(failedRegistration)
      .toMatchObject({
        status: 'PENDING_PAYMENT',
        paymentStatus: 'FAILED',
      });

    const second =
      await online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      );

    expect(second.paymentId)
      .not.toBe(first.paymentId);

    expect(second.attemptId)
      .not.toBe(first.attemptId);

    expect(second.generation)
      .toBe(first.generation);

    expect(second.payment.amount)
      .toBe(first.payment.amount);

    const successful =
      await createEventProviderCallback(
        provider,
        second.attemptId,
        'SUCCEEDED',
      );

    await callbacks.processSignedEvent(
      successful,
    );

    const history =
      await eventPaymentsService()
        .getPaymentHistory(
          student.account.id,
          registration.id,
        );

    expect(history.payments)
      .toHaveLength(2);

    expect(history.payments)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: first.paymentId,
            status: 'FAILED',

            attempts: [
              expect.objectContaining({
                id: first.attemptId,
                status: 'FAILED',
              }),
            ],
          }),

          expect.objectContaining({
            id: second.paymentId,
            status: 'CONFIRMED',

            attempts: [
              expect.objectContaining({
                id: second.attemptId,
                status: 'SUCCEEDED',
              }),
            ],
          }),
        ]),
      );

    for (const payment of history.payments) {
      for (const attempt of payment.attempts) {
        expect(attempt)
          .not.toHaveProperty(
            'providerPayloadDigest',
          );

        expect(attempt)
          .not.toHaveProperty(
            'idempotencyKey',
          );

        expect(attempt)
          .not.toHaveProperty(
            'providerAttemptRef',
          );
      }
    }

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(1);
  });

  it('retains an unknown online outcome and prevents additional online attempts or cash selection', async () => {
    const f = await registrationFixture();

    const student = await createStudent();

    const registration =
      await registrationService().register(
        f.event.id,
        student.account.id,
      );

    const {
      online,
      provider,
      callbacks,
    } = eventOnlinePaymentServices();

    const first =
      await online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      );

    const unknown =
      await createEventProviderCallback(
        provider,
        first.attemptId,
        'UNKNOWN',
      );

    await callbacks.processSignedEvent(
      unknown,
    );

    const repeated =
      await online.initiateOnlinePayment(
        student.account.id,
        registration.id,
      );

    expect(repeated).toMatchObject({
      existingAttempt: true,
      paymentId: first.paymentId,
      attemptId: first.attemptId,

      attempt: {
        status: 'UNKNOWN',
      },
    });

    await expect(
      eventPaymentsService()
        .selectCashPayment(
          student.account.id,
          registration.id,
        ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'PAYMENT_ALREADY_PROCESSING',
      },
    });

    expect(
      await prisma.payment.count({
        where: {
          eventRegistrationId:
            registration.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.paymentAttempt.count({
        where: {
          paymentId: first.paymentId,
        },
      }),
    ).toBe(1);

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(0);
  });

  it('prevents online payment selection when an active cash payment exists and protects registration ownership', async () => {
    const f = await registrationFixture();

    const attendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    const outsider = await createStudent();

    const { online } =
      eventOnlinePaymentServices();

    await expect(
      online.initiateOnlinePayment(
        outsider.account.id,
        attendee.registration.id,
      ),
    ).rejects.toMatchObject({
      status: 404,
    });

    await expect(
      online.initiateOnlinePayment(
        attendee.student.account.id,
        attendee.registration.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'PAYMENT_METHOD_ALREADY_SELECTED',
      },
    });

    expect(
      await prisma.payment.count({
        where: {
          eventRegistrationId:
            attendee.registration.id,
        },
      }),
    ).toBe(1);

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(0);
  });

  it('creates an independent refund obligation when an old failed payment succeeds after a newer payment confirms attendance', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const first =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  await callbacks.processSignedEvent(
    await createEventProviderCallback(
      provider,
      first.attemptId,
      'FAILED',
    ),
  );

  const second =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  await callbacks.processSignedEvent(
    await createEventProviderCallback(
      provider,
      second.attemptId,
      'SUCCEEDED',
    ),
  );

  const lateCapture =
    await createEventProviderCallback(
      provider,
      first.attemptId,
      'SUCCEEDED',
    );

  const result =
    await callbacks.processSignedEvent(
      lateCapture,
    );

  expect(result).toMatchObject({
    eventStatus: 'RECONCILIATION_REQUIRED',
    refundRequired: true,
    attemptStatus:
      'LATE_SUCCESS_REFUND_REQUIRED',
  });

  await callbacks.processSignedEvent(
    lateCapture,
  );

  const originalPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: first.paymentId,
      },
    });

  const validPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: second.paymentId,
      },
    });

  expect(originalPayment.status)
    .toBe('REFUND_REQUIRED');

  expect(validPayment.status)
    .toBe('CONFIRMED');

  const refunds =
    await prisma.eventRefund.findMany({
      where: {
        paymentId: first.paymentId,
      },
    });

  expect(refunds).toHaveLength(1);

  expect(refunds[0]).toMatchObject({
    status: 'REQUIRED',
    reason: 'LATE_CAPTURE',
    generation: registration.generation,
  });

  expect(refunds[0].amount.toFixed(2))
    .toBe('20.00');

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'CONFIRMED',
    paymentStatus: 'PAID',
  });

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(1);
});

it('permanently invalidates an online attempt when cash confirmation fills capacity and records a refund for a later capture', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const cashAttendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  const onlineStudent =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      onlineStudent.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      onlineStudent.account.id,
      registration.id,
    );

  await eventPaymentsService()
    .confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      cashAttendee.payment.id,
    );

  const invalidated =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(invalidated.eventInvalidatedAt)
    .not.toBeNull();

  expect(invalidated.eventInvalidationReason)
    .toBe('CAPACITY_FILLED');

  const result =
    await callbacks.processSignedEvent(
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      ),
    );

  expect(result).toMatchObject({
    eventStatus: 'RECONCILIATION_REQUIRED',
    refundRequired: true,
  });

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'CANCELLED',
    endReason: 'CAPACITY_FILLED',
  });

  const refund =
    await prisma.eventRefund.findUniqueOrThrow({
      where: {
        paymentId: initiated.paymentId,
      },
    });

  expect(refund).toMatchObject({
    status: 'REQUIRED',
    reason: 'CAPACITY',
  });

  expect(refund.amount.toFixed(2))
    .toBe('20.00');

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(1);

  const finalAttempt =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(finalAttempt.status)
    .toBe('LATE_SUCCESS_REFUND_REQUIRED');

  expect(finalAttempt.eventInvalidatedAt)
    .toEqual(
      invalidated.eventInvalidatedAt,
    );
});
it('rejects a reused provider event identity with a different signed payload', async () => {
  const f = await registrationFixture();

  const student =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const signed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  await callbacks.processSignedEvent(
    signed,
  );

  const original =
    JSON.parse(signed.payload);

  const modifiedPayload =
    JSON.stringify({
      ...original,
      outcome: 'FAILED',
    });

  const modifiedSignature =
    createHmac(
      'sha256',
      'integration-test-only-payment-secret-32-characters',
    )
      .update(modifiedPayload, 'utf8')
      .digest('hex');

  await expect(
    callbacks.processSignedEvent({
      payload: modifiedPayload,
      signature: modifiedSignature,
    }),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code:
        'PROVIDER_EVENT_IDENTITY_CONFLICT',
    },
  });

  const stored =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: initiated.paymentId,
      },
    });

  expect(stored.status)
    .toBe('CONFIRMED');

  expect(
    await prisma.paymentProviderEvent.count({
      where: {
        paymentAttemptId:
          initiated.attemptId,
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);
});


it('rejects a correctly signed provider callback containing an unsupported currency without modifying payment state', async () => {
  const f = await registrationFixture();

  const student =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const signed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  const payload =
    JSON.stringify({
      ...JSON.parse(signed.payload),
      currency: 'USD',
    });

  const signature =
    createHmac(
      'sha256',
      'integration-test-only-payment-secret-32-characters',
    )
      .update(payload, 'utf8')
      .digest('hex');

  await expect(
    callbacks.processSignedEvent({
      payload,
      signature,
    }),
  ).rejects.toMatchObject({
    status: 400,
  });

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: initiated.paymentId,
      },
    });

  expect(payment).toMatchObject({
    status: 'PROCESSING',
    currency: 'ILS',
    confirmedAt: null,
  });

  const attempt =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(attempt.status)
    .toBe('PROCESSING');

  expect(
    await prisma.paymentProviderEvent.count({
      where: {
        paymentAttemptId:
          initiated.attemptId,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: initiated.paymentId,
      },
    }),
  ).toBe(0);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});
it('records a refund without confirming attendance when an online capture arrives after event cancellation', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const cancelledAt = clock[0].now;

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      cancelledAt,
      registrationOpen: false,
    },
  });

  const signed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  const result =
    await callbacks.processSignedEvent(
      signed,
    );

  expect(result).toMatchObject({
    eventStatus: 'RECONCILIATION_REQUIRED',

    refundRequired: true,

    attemptStatus:
      'LATE_SUCCESS_REFUND_REQUIRED',
  });

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: initiated.paymentId,
      },
    });

  expect(payment).toMatchObject({
    status: 'REFUND_REQUIRED',

    confirmedAt: null,
  });

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored.status)
    .not.toBe('CONFIRMED');

  const refund =
    await prisma.eventRefund
      .findUniqueOrThrow({
        where: {
          paymentId: initiated.paymentId,
        },
      });

  expect(refund).toMatchObject({
    status: 'REQUIRED',

    generation: registration.generation,
  });

  expect(refund.amount.toFixed(2))
    .toBe('20.00');

  await callbacks.processSignedEvent(
    signed,
  );

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: initiated.paymentId,
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: registration.id,

        generation: registration.generation,

        kind: 'CONFIRMED',
      },
    }),
  ).toBe(0);
});



it('refunds an old-generation online capture after organizer conversion without modifying current organizer participation', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const student = await createStudent();

  const registrations =
    registrationService();

  const registration =
    await registrations.register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

 await convertAttendeeThroughCollaboration(
  f,
  student.student.id,
);

  const converted =
    await registrations.findOwnRegistration(
      registration.id,
      student.account.id,
    );

  expect(converted).toMatchObject({
    id: registration.id,

    generation:
      registration.generation + 1,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',

    amountDue: '0.00',
  });

  const invalidated =
    await prisma.paymentAttempt
      .findUniqueOrThrow({
        where: {
          id: initiated.attemptId,
        },
      });

  expect(invalidated.eventInvalidatedAt)
    .not.toBeNull();

  expect(invalidated.eventInvalidationReason)
    .toBe('REGISTRATION_TERMINATED');

  const signed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  const result =
    await callbacks.processSignedEvent(
      signed,
    );

  expect(result).toMatchObject({
    eventStatus: 'RECONCILIATION_REQUIRED',

    refundRequired: true,

    attemptStatus:
      'LATE_SUCCESS_REFUND_REQUIRED',
  });

  const organizer =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(organizer).toMatchObject({
    generation:
      registration.generation + 1,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',
  });

  expect(organizer.amountDue.isZero())
    .toBe(true);

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: initiated.paymentId,
      },
    });

  expect(payment).toMatchObject({
    status: 'REFUND_REQUIRED',

    eventRegistrationGeneration:
      registration.generation,

    confirmedAt: null,
  });

  const refund =
    await prisma.eventRefund
      .findUniqueOrThrow({
        where: {
          paymentId: initiated.paymentId,
        },
      });

  expect(refund).toMatchObject({
    registrationId: registration.id,

    generation: registration.generation,

    status: 'REQUIRED',
  });

  expect(refund.amount.toFixed(2))
    .toBe('20.00');

  await callbacks.processSignedEvent(
    signed,
  );

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: initiated.paymentId,
      },
    }),
  ).toBe(1);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: registration.id,

        eventRegistrationGeneration:
          organizer.generation,
      },
    }),
  ).toBe(0);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);
});


it('blocks new payment initiation during a revision freeze while settling an existing online attempt against its original quote', async () => {
  const f = await registrationFixture();

  const firstStudent =
    await createStudent();

  const secondStudent =
    await createStudent();

  const registrations =
    registrationService();

  const firstRegistration =
    await registrations.register(
      f.event.id,
      firstStudent.account.id,
    );

  const secondRegistration =
    await registrations.register(
      f.event.id,
      secondStudent.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      firstStudent.account.id,
      firstRegistration.id,
    );

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      registrationFrozenAt: new Date(),
    },
  });

  await expect(
    online.initiateOnlinePayment(
      secondStudent.account.id,
      secondRegistration.id,
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code: 'EVENT_REVISION_PENDING',
    },
  });

  await expect(
    eventPaymentsService()
      .selectCashPayment(
        secondStudent.account.id,
        secondRegistration.id,
      ),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code: 'EVENT_REVISION_PENDING',
    },
  });

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId:
          secondRegistration.id,
      },
    }),
  ).toBe(0);

  const result =
    await callbacks.processSignedEvent(
      await createEventProviderCallback(
        provider,
        initiated.attemptId,
        'SUCCEEDED',
      ),
    );

  expect(result).toMatchObject({
    eventStatus: 'APPLIED',

    registrationStatus: 'CONFIRMED',

    paymentStatus: 'CONFIRMED',

    attemptStatus: 'SUCCEEDED',
  });

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: firstRegistration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'CONFIRMED',

    paymentStatus: 'PAID',

    registeredRevision:
      firstRegistration.registeredRevision,
  });

  expect(stored.amountDue.toFixed(2))
    .toBe('20.00');

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: initiated.paymentId,
      },
    }),
  ).toBe(0);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);
});
it('automatically completes a simulated event payment through the verified provider dispatcher in development mode', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const automatic =
    new AutomaticPaymentSimulationService(
      new ConfigService({
        NODE_ENV: 'development',

        ENABLE_PAYMENT_SIMULATION:
          'true',

        ENABLE_AUTOMATIC_PAYMENT_SIMULATION:
          'true',
      }),

      prisma,

      provider,

      callbacks,
    );

  expect(automatic.isEnabled())
    .toBe(true);

  expect(
    await automatic.complete(
      initiated.attemptId,
    ),
  ).toBe(true);

  const stored =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

  expect(stored).toMatchObject({
    status: 'CONFIRMED',

    paymentStatus: 'PAID',
  });

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: initiated.paymentId,
      },
    });

  expect(payment.status)
    .toBe('CONFIRMED');

  expect(
    await automatic.complete(
      initiated.attemptId,
    ),
  ).toBe(false);

  expect(
    await prisma.paymentProviderEvent.count({
      where: {
        paymentAttemptId:
          initiated.attemptId,
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);

 await automatic.onModuleDestroy();
});


it.each([
  ['production', 'true', 'true'],

  ['test', 'true', 'true'],

  ['development', 'false', 'true'],

  ['development', 'true', 'false'],
])(
  'disables automatic simulation with environment %s and flags %s %s',

  async (
    environment,
    simulationEnabled,
    automaticEnabled,
  ) => {
    const {
      provider,
      callbacks,
    } = eventOnlinePaymentServices();

    const automatic =
      new AutomaticPaymentSimulationService(
        new ConfigService({
          NODE_ENV: environment,

          ENABLE_PAYMENT_SIMULATION:
            simulationEnabled,

          ENABLE_AUTOMATIC_PAYMENT_SIMULATION:
            automaticEnabled,
        }),

        prisma,

        provider,

        callbacks,
      );

    expect(automatic.isEnabled())
      .toBe(false);

    expect(
      automatic.schedule(
        randomUUID(),
      ),
    ).toBe(false);

    expect(
      await automatic.complete(
        randomUUID(),
      ),
    ).toBe(false);

    await automatic.onModuleDestroy();
  },
);


it('prevents duplicate automatic simulation timers for the same payment attempt', async () => {  const {
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const automatic =
    new AutomaticPaymentSimulationService(
      new ConfigService({
        NODE_ENV: 'development',

        ENABLE_PAYMENT_SIMULATION:
          'true',

        ENABLE_AUTOMATIC_PAYMENT_SIMULATION:
          'true',
      }),

      prisma,

      provider,

      callbacks,
    );

  const attemptId =
    randomUUID();

  try {
    expect(
      automatic.schedule(attemptId),
    ).toBe(true);

    expect(
      automatic.schedule(attemptId),
    ).toBe(false);
  } finally {
    await automatic.onModuleDestroy();
  }
});

it('blocks cash collection and confirmation when an earlier failed online payment receives a late capture', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registrations =
    registrationService();

  const cash =
    eventPaymentsService();

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const registration =
    await registrations.register(
      f.event.id,
      student.account.id,
    );

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const failed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'FAILED',
    );

  await callbacks.processSignedEvent(failed);

  const selectedCash =
    await cash.selectCashPayment(
      student.account.id,
      registration.id,
    );

  const lateCapture =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  await callbacks.processSignedEvent(
    lateCapture,
  );

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  const administrator =
    await createAdmin(
      event.clubId,
      'SECOND_ADMIN',
    );

  const collection =
    await cash.getPendingCashPayments(
      administrator.account.id,
      event.id,
    );

  const row =
    collection.payments.find(
      payment =>
        payment.paymentId ===
          selectedCash.payment.id,
    );

  expect(row).toMatchObject({
    collectable: false,
    blockingReason:
      'PREVIOUS_REFUND_UNRESOLVED',
  });

  await expect(
    cash.confirmCashPayment(
      administrator.account.id,
      event.id,
      selectedCash.payment.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'PREVIOUS_REFUND_UNRESOLVED',
    }),
  });

  const storedCash =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: selectedCash.payment.id,
      },
    });

  expect(storedCash.status)
    .toBe('AWAITING_CASH');

  const refund =
    await prisma.eventRefund.findUniqueOrThrow({
      where: {
        paymentId: initiated.paymentId,
      },
    });

  expect(refund).toMatchObject({
    status: 'REQUIRED',
    registrationId: registration.id,
  });

  expect(
    await confirmedAttendeeCount(event.id),
  ).toBe(0);
});

it('prevents new automatic payment simulation scheduling after service shutdown', async () => {
  const {
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const automatic =
    new AutomaticPaymentSimulationService(
      new ConfigService({
        NODE_ENV: 'development',

        ENABLE_PAYMENT_SIMULATION:
          'true',

        ENABLE_AUTOMATIC_PAYMENT_SIMULATION:
          'true',
      }),

      prisma,

      provider,

      callbacks,
    );

  expect(
    automatic.schedule(randomUUID()),
  ).toBe(true);

  await automatic.onModuleDestroy();

  expect(
    automatic.schedule(randomUUID()),
  ).toBe(false);
});

it('blocks cash collection and confirmation when an earlier failed online payment receives a late capture', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registrations =
    registrationService();

  const cash =
    eventPaymentsService();

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const registration =
    await registrations.register(
      f.event.id,
      student.account.id,
    );

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const failed =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'FAILED',
    );

  await callbacks.processSignedEvent(failed);

  const selectedCash =
    await cash.selectCashPayment(
      student.account.id,
      registration.id,
    );

  const lateCapture =
    await createEventProviderCallback(
      provider,
      initiated.attemptId,
      'SUCCEEDED',
    );

  await callbacks.processSignedEvent(
    lateCapture,
  );

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  const administrator =
    await createAdmin(
      event.clubId,
      'SECOND_ADMIN',
    );

  const collection =
    await cash.getPendingCashPayments(
      administrator.account.id,
      event.id,
    );

  const row =
    collection.payments.find(
      payment =>
        payment.paymentId ===
          selectedCash.payment.id,
    );

  expect(row).toMatchObject({
    collectable: false,
    blockingReason:
      'PREVIOUS_REFUND_UNRESOLVED',
  });

  await expect(
    cash.confirmCashPayment(
      administrator.account.id,
      event.id,
      selectedCash.payment.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'PREVIOUS_REFUND_UNRESOLVED',
    }),
  });

  const storedCash =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: selectedCash.payment.id,
      },
    });

  expect(storedCash.status)
    .toBe('AWAITING_CASH');

  const refund =
    await prisma.eventRefund.findUniqueOrThrow({
      where: {
        paymentId: initiated.paymentId,
      },
    });

  expect(refund).toMatchObject({
    status: 'REQUIRED',
    registrationId: registration.id,
  });

  expect(
    await confirmedAttendeeCount(event.id),
  ).toBe(0);
});

it('prevents new automatic payment simulation scheduling after service shutdown', async () => {
  const {
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const automatic =
    new AutomaticPaymentSimulationService(
      new ConfigService({
        NODE_ENV: 'development',

        ENABLE_PAYMENT_SIMULATION:
          'true',

        ENABLE_AUTOMATIC_PAYMENT_SIMULATION:
          'true',
      }),

      prisma,

      provider,

      callbacks,
    );

  expect(
    automatic.schedule(randomUUID()),
  ).toBe(true);

   await automatic.onModuleDestroy();

  expect(
    automatic.schedule(randomUUID()),
  ).toBe(false);
});

it('automatically confirms a simulated event payment after the scheduled delay', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const {
    online,
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const initiated =
    await online.initiateOnlinePayment(
      student.account.id,
      registration.id,
    );

  const automatic =
    new AutomaticPaymentSimulationService(
      new ConfigService({
        NODE_ENV: 'development',
        ENABLE_PAYMENT_SIMULATION: 'true',
        ENABLE_AUTOMATIC_PAYMENT_SIMULATION: 'true',
      }),

      prisma,
      provider,
      callbacks,
    );

  try {
    expect(
      automatic.schedule(initiated.attemptId),
    ).toBe(true);

    const deadline = Date.now() + 8000;

    let confirmed = false;

    while (Date.now() < deadline) {
      const payment =
        await prisma.payment.findUniqueOrThrow({
          where: {
            id: initiated.paymentId,
          },
        });

      if (payment.status === 'CONFIRMED') {
        confirmed = true;
        break;
      }

      await new Promise<void>(resolve => {
        setTimeout(resolve, 100);
      });
    }

    expect(confirmed).toBe(true);

    const stored =
      await prisma.eventRegistration.findUniqueOrThrow({
        where: {
          id: registration.id,
        },
      });

    expect(stored).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(1);

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          paymentAttemptId: initiated.attemptId,
        },
      }),
    ).toBe(1);
  } finally {
    await automatic.onModuleDestroy();
  }
}, 15000);

it('waits for an actively executing automatic simulation callback during shutdown', async () => {
  const {
    provider,
    callbacks,
  } = eventOnlinePaymentServices();

  const automatic =
    new AutomaticPaymentSimulationService(
      new ConfigService({
        NODE_ENV: 'development',
        ENABLE_PAYMENT_SIMULATION: 'true',
        ENABLE_AUTOMATIC_PAYMENT_SIMULATION: 'true',
      }),

      prisma,
      provider,
      callbacks,
    );

  let release!: () => void;
  let markStarted!: () => void;

  const started = new Promise<void>(resolve => {
    markStarted = resolve;
  });

  const blocked = new Promise<void>(resolve => {
    release = resolve;
  });

  const complete = jest
    .spyOn(automatic, 'complete')
    .mockImplementation(async () => {
      markStarted();

      await blocked;

      return true;
    });

  try {
    expect(
      automatic.schedule(randomUUID()),
    ).toBe(true);

    await started;

    let shutdownFinished = false;

    const shutdown = automatic
      .onModuleDestroy()
      .then(() => {
        shutdownFinished = true;
      });

    await Promise.resolve();

    expect(shutdownFinished).toBe(false);

    expect(
      automatic.schedule(randomUUID()),
    ).toBe(false);

    release();

    await shutdown;

    expect(shutdownFinished).toBe(true);

    expect(complete).toHaveBeenCalledTimes(1);
  } finally {
    release();

    await automatic.onModuleDestroy();

    complete.mockRestore();
  }
}, 10000);



});

  describe('Sprint 9D - Event cash payments', () => {
  it('selects cash using the frozen quote without reserving a seat or duplicating payments', async () => {
    const f = await registrationFixture({
      capacity: 1,
      nonMemberFee: '20.00',
    });

    const student = await createStudent();

    const registration =
      await registrationService().register(
        f.event.id,
        student.account.id,
      );

    // A later price must not change the frozen quote.
    await prisma.event.update({
      where: { id: f.event.id },
      data: {
        nonMemberFee: '35.00',
      },
    });

    const payments = eventPaymentsService();

    const results = await Promise.all([
      payments.selectCashPayment(
        student.account.id,
        registration.id,
      ),

      payments.selectCashPayment(
        student.account.id,
        registration.id,
      ),
    ]);

    expect(results[0].payment.id)
      .toBe(results[1].payment.id);

    expect(results[0].payment)
      .toMatchObject({
        registrationId: registration.id,
        generation: registration.generation,
        amount: '20.00',
        currency: 'ILS',
        method: 'IN_PERSON',
        status: 'AWAITING_CASH',
        confirmedAt: null,
      });

    expect(
      await prisma.payment.count({
        where: {
          eventRegistrationId: registration.id,
        },
      }),
    ).toBe(1);

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(0);

    const stored =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: { id: registration.id },
        });

    expect(stored).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
    });
  });

  it('confirms cash atomically without creating membership and preserves the original confirmation on retry', async () => {
    const f = await registrationFixture();

    const attendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    const payments = eventPaymentsService();

    const membershipCountBefore =
      await prisma.membership.count({
        where: {
          studentId:
            attendee.student.student.id,
        },
      });

    const first =
      await payments.confirmCashPayment(
        f.admin.account.id,
        f.event.id,
        attendee.payment.id,
      );

    expect(first).toMatchObject({
      registrationId:
        attendee.registration.id,
      registrationStatus: 'CONFIRMED',
      paymentStatus: 'PAID',
      alreadyConfirmed: false,
    });

    expect(first.payment).toMatchObject({
      status: 'CONFIRMED',
      amount: '20.00',
      currency: 'ILS',
      confirmedByAccountId:
        f.admin.account.id,
    });

    expect(first.payment.confirmedAt)
      .not.toBeNull();

    const repeated =
      await payments.confirmCashPayment(
        f.admin.account.id,
        f.event.id,
        attendee.payment.id,
      );

    expect(repeated.alreadyConfirmed)
      .toBe(true);

    expect(repeated.payment)
      .toEqual(first.payment);

    const stored =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: attendee.registration.id,
          },
        });

    expect(stored).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });

    expect(stored.confirmedAt)
      .toEqual(first.payment.confirmedAt);

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(1);

    expect(
      await prisma.membership.count({
        where: {
          studentId:
            attendee.student.student.id,
        },
      }),
    ).toBe(membershipCountBefore);

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId:
            attendee.registration.id,
          generation:
            attendee.registration.generation,
          kind: 'CONFIRMED',
        },
      }),
    ).toBe(1);
  });

  it('serializes concurrent confirmations of the same payment', async () => {
    const f = await registrationFixture({
      capacity: 1,
    });

    const attendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    const payments = eventPaymentsService();

    const results = await Promise.all([
      payments.confirmCashPayment(
        f.admin.account.id,
        f.event.id,
        attendee.payment.id,
      ),

      payments.confirmCashPayment(
        f.admin.account.id,
        f.event.id,
        attendee.payment.id,
      ),
    ]);

    expect(
      results.filter(
        result => !result.alreadyConfirmed,
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        result => result.alreadyConfirmed,
      ),
    ).toHaveLength(1);

    expect(results[0].payment)
      .toEqual(results[1].payment);

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(1);

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId:
            attendee.registration.id,
          kind: 'CONFIRMED',
        },
      }),
    ).toBe(1);
  });

  it('rejects unauthorized cash operations without changing payment or registration state', async () => {
    const f = await registrationFixture();

    const attendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    const outsider = await createStudent();

    const payments = eventPaymentsService();

    const unauthorizedAccounts = [
      attendee.student.account.id,
      outsider.account.id,
      f.reviewer.account.id,
      f.admin.deanship.id,
    ];

    for (const accountId of unauthorizedAccounts) {
      await expect(
        payments.confirmCashPayment(
          accountId,
          f.event.id,
          attendee.payment.id,
        ),
      ).rejects.toMatchObject({
        status: 403,
      });

      await expect(
        payments.getPendingCashPayments(
          accountId,
          f.event.id,
        ),
      ).rejects.toMatchObject({
        status: 403,
      });
    }

    const stored =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: attendee.payment.id,
        },
      });

    expect(stored).toMatchObject({
      status: 'AWAITING_CASH',
      confirmedAt: null,
      confirmedByAccountId: null,
    });

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(0);
  });

  it('protects payment ownership and returns safe payment history', async () => {
    const f = await registrationFixture();

    const attendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    const outsider = await createStudent();

    const payments = eventPaymentsService();

    await expect(
      payments.selectCashPayment(
        outsider.account.id,
        attendee.registration.id,
      ),
    ).rejects.toMatchObject({
      status: 404,
    });

    await expect(
      payments.getPaymentHistory(
        outsider.account.id,
        attendee.registration.id,
      ),
    ).rejects.toMatchObject({
      status: 404,
    });

    const history =
      await payments.getPaymentHistory(
        attendee.student.account.id,
        attendee.registration.id,
      );

    expect(history.payments)
      .toHaveLength(1);

    expect(history.payments[0])
      .toMatchObject({
        id: attendee.payment.id,
        amount: '20.00',
        currency: 'ILS',
        status: 'AWAITING_CASH',
        attempts: [],
        refund: null,
      });

    expect(history.payments[0])
      .not.toHaveProperty(
        'membershipApplicationId',
      );

    expect(history.payments[0])
      .not.toHaveProperty(
        'providerPayload',
      );
  });

  it('allows only one cash confirmation for the final attendee seat', async () => {
    const f = await registrationFixture({
      capacity: 1,
    });

    const first =
      await createPendingCashAttendee(
        f.event.id,
      );

    const second =
      await createPendingCashAttendee(
        f.event.id,
      );

    const payments = eventPaymentsService();

    const results =
      await Promise.allSettled([
        payments.confirmCashPayment(
          f.admin.account.id,
          f.event.id,
          first.payment.id,
        ),

        payments.confirmCashPayment(
          f.admin.account.id,
          f.event.id,
          second.payment.id,
        ),
      ]);

    expect(
      results.filter(
        result => result.status === 'fulfilled',
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        result => result.status === 'rejected',
      ),
    ).toHaveLength(1);

    const loser =
      results[0].status === 'rejected'
        ? first
        : second;

    const losingResult =
      results.find(
        result => result.status === 'rejected',
      );

    if (losingResult?.status !== 'rejected') {
      throw new Error(
        'Expected a capacity conflict.',
      );
    }

    expect(losingResult.reason)
      .toMatchObject({
        status: 409,
        response: {
          code: 'EVENT_FULL',
        },
      });

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(1);

    const storedLoser =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: loser.registration.id,
          },
        });

    expect(storedLoser).toMatchObject({
      status: 'CANCELLED',
      paymentStatus: 'FAILED',
      endReason: 'CAPACITY_FILLED',
    });

    const losingPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: loser.payment.id,
        },
      });

    expect(losingPayment).toMatchObject({
      status: 'EXPIRED',
      confirmedAt: null,
    });

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId:
            loser.registration.id,
          kind: 'CANCELLED',
        },
      }),
    ).toBe(1);
  });

  it('retains pending cash while full but prevents collection or new cash selection', async () => {
    const f = await registrationFixture({
      capacity: 1,
    });

    const first =
      await createPendingCashAttendee(
        f.event.id,
      );

    const waiting =
      await createPendingCashAttendee(
        f.event.id,
      );

    const thirdStudent =
      await createStudent();

    const thirdRegistration =
      await registrationService().register(
        f.event.id,
        thirdStudent.account.id,
      );

    const payments = eventPaymentsService();

    const before =
      await payments.getPendingCashPayments(
        f.admin.account.id,
        f.event.id,
      );

    expect(before.total).toBe(2);

    expect(
      before.payments.every(
        row => row.collectable,
      ),
    ).toBe(true);

    await payments.confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      first.payment.id,
    );

    const after =
      await payments.getPendingCashPayments(
        f.admin.account.id,
        f.event.id,
      );

    expect(after.total).toBe(1);
    expect(after.remainingSeats).toBe(0);

    expect(after.payments[0]).toMatchObject({
      paymentId: waiting.payment.id,
      collectable: false,
      blockingReason: 'EVENT_FULL',
    });

    await expect(
      payments.selectCashPayment(
        thirdStudent.account.id,
        thirdRegistration.id,
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'EVENT_FULL',
      },
    });

    const storedWaiting =
      await prisma.eventRegistration
        .findUniqueOrThrow({
          where: {
            id: waiting.registration.id,
          },
        });

    expect(storedWaiting.status)
      .toBe('PENDING_PAYMENT');

    expect(
      await prisma.payment.count({
        where: {
          eventRegistrationId:
            thirdRegistration.id,
        },
      }),
    ).toBe(0);
  });

  it.each([
    ['FREE'],
    ['ORGANIZER'],
  ] as const)(
    'rejects cash selection for %s participation',
    async participation => {
      const f = await registrationFixture({
        isFree: participation === 'FREE',
      });

      const accountId =
        participation === 'ORGANIZER'
          ? f.admin.account.id
          : (await createStudent()).account.id;

      let registrationId: string;

      if (participation === 'ORGANIZER') {
        const organizer =
          await prisma.eventRegistration
            .findUniqueOrThrow({
              where: {
                eventId_accountId: {
                  eventId: f.event.id,
                  accountId,
                },
              },
            });

        registrationId = organizer.id;
      } else {
        const registration =
          await registrationService().register(
            f.event.id,
            accountId,
          );

        registrationId = registration.id;
      }

      await expect(
        eventPaymentsService()
          .selectCashPayment(
            accountId,
            registrationId,
          ),
      ).rejects.toMatchObject({
        status: 409,
      });

      expect(
        await prisma.payment.count({
          where: {
            eventRegistrationId:
              registrationId,
          },
        }),
      ).toBe(0);
    },
  );

  it('rejects confirmation when the stored payment differs from the frozen quote', async () => {
    const f = await registrationFixture();

    const attendee =
      await createPendingCashAttendee(
        f.event.id,
      );

    await prisma.payment.update({
      where: {
        id: attendee.payment.id,
      },
      data: {
        amount: '21.00',
      },
    });

    await expect(
      eventPaymentsService()
        .confirmCashPayment(
          f.admin.account.id,
          f.event.id,
          attendee.payment.id,
        ),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'PAYMENT_QUOTE_MISMATCH',
      },
    });

    expect(
      await confirmedAttendeeCount(f.event.id),
    ).toBe(0);

    const stored =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: attendee.payment.id,
        },
      });

    expect(stored.status)
      .toBe('AWAITING_CASH');
  });


  it('rejects cash selection and confirmation after the payment deadline without confirming a seat', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  const secondStudent =
    await createStudent();

  const secondRegistration =
    await registrationService().register(
      f.event.id,
      secondStudent.account.id,
    );

  const expiredDeadline =
    new Date(Date.now() - 1000);

  await prisma.event.update({
    where: {
      id: f.event.id,
    },
    data: {
      registrationDeadlineAt:
        expiredDeadline,
    },
  });

  const payments = eventPaymentsService();

  await expect(
    payments.selectCashPayment(
      secondStudent.account.id,
      secondRegistration.id,
    ),
  ).rejects.toMatchObject({
    status: 409,
    response: {
      code: 'REGISTRATION_DEADLINE_PASSED',
    },
  });

  await expect(
    payments.confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      attendee.payment.id,
    ),
  ).rejects.toMatchObject({
    status: 409,
    response: {
      code: 'REGISTRATION_DEADLINE_PASSED',
    },
  });

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(0);

  const stored =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(stored.confirmedAt)
    .toBeNull();

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId:
          secondRegistration.id,
      },
    }),
  ).toBe(0);
});

it('prevents a pending cash payment from being collected after an attendee becomes an organizer', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  await convertAttendeeThroughCollaboration(
  f,
  attendee.student.student.id,
);

  const payments = eventPaymentsService();

  await expect(
    payments.confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      attendee.payment.id,
    ),
  ).rejects.toMatchObject({
    status: 409,
    response: {
      code: 'ORGANIZER_PAYMENT_FORBIDDEN',
    },
  });

  const registration =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: attendee.registration.id,
        },
      });

  expect(registration).toMatchObject({
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
    generation:
      attendee.registration.generation + 1,
  });

  expect(
    registration.amountDue.toFixed(2),
  ).toBe('0.00');

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(payment).toMatchObject({
    status: 'EXPIRED',
    confirmedAt: null,
  });

  const pending =
    await payments.getPendingCashPayments(
      f.admin.account.id,
      f.event.id,
    );

  expect(
    pending.payments.some(
      row => row.paymentId === payment.id,
    ),
  ).toBe(false);

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(0);
});

it('preserves previous-generation payment history after organizer conversion', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

 await convertAttendeeThroughCollaboration(
  f,
  attendee.student.student.id,
);

  await registrationService()
    .findOwnRegistration(
      attendee.registration.id,
      attendee.student.account.id,
    );

  const history =
    await eventPaymentsService()
      .getPaymentHistory(
        attendee.student.account.id,
        attendee.registration.id,
      );

  expect(history.generation)
    .toBe(
      attendee.registration.generation + 1,
    );

  expect(history.payments)
    .toHaveLength(1);

  expect(history.payments[0])
    .toMatchObject({
      id: attendee.payment.id,
      generation:
        attendee.registration.generation,
      status: 'EXPIRED',
      amount: '20.00',
      currency: 'ILS',
      refund: null,
    });
});

it('denies collaborator, unrelated and revoked administrators while preserving primary administrator authority', async () => {
  const f = await registrationFixture();

  const collaborator = await createClub();

  const collaboratorAdmin =
    await createAdmin(collaborator.id);

  const unrelatedClub = await createClub();

  const unrelatedAdmin =
    await createAdmin(unrelatedClub.id);

  const secondAdmin =
    await createAdmin(
      f.club.id,
      'SECOND_ADMIN',
    );

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  await prisma.eventClub.create({
    data: {
      eventId: f.event.id,
      clubId: collaborator.id,
      status: 'ACCEPTED',
      acceptedRevision: event.revision,
      invitedByAccountId: f.admin.account.id,
    },
  });

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  const payments = eventPaymentsService();

  const unauthorizedAccounts = [
    collaboratorAdmin.account.id,
    unrelatedAdmin.account.id,
  ];

  for (const accountId of unauthorizedAccounts) {
    await expect(
      payments.confirmCashPayment(
        accountId,
        f.event.id,
        attendee.payment.id,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      payments.getPendingCashPayments(
        accountId,
        f.event.id,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });
  }

  await adminService.revokeAdmin(
    f.club.id,
    f.admin.assignment.id,
    f.admin.deanship.id,
  );

  await expect(
    payments.confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      attendee.payment.id,
    ),
  ).rejects.toMatchObject({
    status: 403,
  });

  await expect(
    payments.getPendingCashPayments(
      f.admin.account.id,
      f.event.id,
    ),
  ).rejects.toMatchObject({
    status: 403,
  });

  const unchanged =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(unchanged).toMatchObject({
    status: 'AWAITING_CASH',
    confirmedAt: null,
    confirmedByAccountId: null,
  });

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(0);

  const pending =
    await payments.getPendingCashPayments(
      secondAdmin.account.id,
      f.event.id,
    );

  expect(pending.payments).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        paymentId: attendee.payment.id,
        collectable: true,
      }),
    ]),
  );

  const confirmed =
    await payments.confirmCashPayment(
      secondAdmin.account.id,
      f.event.id,
      attendee.payment.id,
    );

  expect(confirmed.payment).toMatchObject({
    status: 'CONFIRMED',
    confirmedByAccountId:
      secondAdmin.account.id,
  });

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(1);
});


it('allows two distinct primary administrators to confirm the same payment only once', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const secondAdmin =
    await createAdmin(
      f.club.id,
      'SECOND_ADMIN',
    );

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  const payments = eventPaymentsService();

  const results = await Promise.all([
    payments.confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      attendee.payment.id,
    ),

    payments.confirmCashPayment(
      secondAdmin.account.id,
      f.event.id,
      attendee.payment.id,
    ),
  ]);

  const successful =
    results.filter(
      result => !result.alreadyConfirmed,
    );

  const repeated =
    results.filter(
      result => result.alreadyConfirmed,
    );

  expect(successful).toHaveLength(1);

  expect(repeated).toHaveLength(1);

  expect(successful[0].payment)
    .toEqual(repeated[0].payment);

  expect([
    f.admin.account.id,
    secondAdmin.account.id,
  ]).toContain(
    successful[0].payment.confirmedByAccountId,
  );

  const stored =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(stored.confirmedByAccountId)
    .toBe(
      successful[0].payment.confirmedByAccountId,
    );

  expect(stored.confirmedAt)
    .toEqual(
      successful[0].payment.confirmedAt,
    );

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(1);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId:
          attendee.registration.id,

        generation:
          attendee.registration.generation,

        kind: 'CONFIRMED',
      },
    }),
  ).toBe(1);
});


it('prevents an attendee who becomes an effective primary administrator from confirming their own cash payment', async () => {
  const f = await registrationFixture();

  const attendee =
    await createPendingCashAttendee(
      f.event.id,
    );

  await addActiveMembership(
    f.club.id,
    attendee.student.student.id,
  );

  const appointment =
    await prisma.boardAppointment.create({
      data: {
        clubId: f.club.id,

        studentId:
          attendee.student.student.id,

        position: 'Vice President',

        startDate:
          new Date(Date.now() - DAY_MS),

        endDate:
          new Date(Date.now() + 180 * DAY_MS),
      },
    });

  await adminService.assignAdmin(
    f.club.id,
    {
      boardAppointmentId: appointment.id,
      position: 'SECOND_ADMIN',
    },
    f.admin.deanship.id,
  );

  const payments = eventPaymentsService();

  await expect(
    payments.confirmCashPayment(
      attendee.student.account.id,
      f.event.id,
      attendee.payment.id,
    ),
  ).rejects.toMatchObject({
    status: 403,
    response: {
      code: 'SELF_CONFIRMATION_FORBIDDEN',
    },
  });

  const stored =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: attendee.payment.id,
      },
    });

  expect(stored.confirmedAt)
    .toBeNull();

  expect(stored.confirmedByAccountId)
    .toBeNull();

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(0);
});


it('allows pending cash collection after organizer conversion releases a seat before the deadline', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const first =
    await createPendingCashAttendee(
      f.event.id,
    );

  const waiting =
    await createPendingCashAttendee(
      f.event.id,
    );

  const payments = eventPaymentsService();

  await payments.confirmCashPayment(
    f.admin.account.id,
    f.event.id,
    first.payment.id,
  );

  const full =
    await payments.getPendingCashPayments(
      f.admin.account.id,
      f.event.id,
    );

  expect(full.remainingSeats).toBe(0);

  expect(full.payments).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        paymentId: waiting.payment.id,
        collectable: false,
        blockingReason: 'EVENT_FULL',
      }),
    ]),
  );

  await convertAttendeeThroughCollaboration(
  f,
  first.student.student.id,
);

  const reopened =
    await payments.getPendingCashPayments(
      f.admin.account.id,
      f.event.id,
    );

  expect(reopened.remainingSeats).toBe(1);

  expect(reopened.payments).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        paymentId: waiting.payment.id,
        collectable: true,
        blockingReason: null,
      }),
    ]),
  );

  const confirmed =
    await payments.confirmCashPayment(
      f.admin.account.id,
      f.event.id,
      waiting.payment.id,
    );

  expect(confirmed).toMatchObject({
    registrationStatus: 'CONFIRMED',
    paymentStatus: 'PAID',
  });

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(1);

  const converted =
    await prisma.eventRegistration
      .findUniqueOrThrow({
        where: {
          id: first.registration.id,
        },
      });

  expect(converted).toMatchObject({
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
  });

  const refunds =
    await prisma.eventRefund.findMany({
      where: {
        paymentId: first.payment.id,
      },
    });

  expect(refunds).toHaveLength(1);

  expect(refunds[0]).toMatchObject({
    reason: 'ORGANIZER_CONVERSION',
    status: 'REQUIRED',
  });

  expect(refunds[0].amount.toFixed(2))
    .toBe('20.00');
});


});

it('immediately confirms an eligible free attendee without creating a payment', async () => {
  const f = await registrationFixture({
    isFree: true,
  });

  const student = await createStudent();

  const result =
    await registrationService().register(
      f.event.id,

      student.account.id,
    );

  expect(result).toMatchObject({
    eventId: f.event.id,

    participationType: 'ATTENDEE',

    generation: 1,

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',

    amountDue: '0.00',

    currency: 'ILS',

    registeredRevision: 1,
  });

  expect(result.confirmedAt)
    .not.toBeNull();

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: result.id,
      },
    }),
  ).toBe(0);

  const history =
    await prisma.eventRegistrationHistory.findMany({
      where: {
        registrationId: result.id,
      },
    });

  expect(
    history.map(row => row.kind).sort(),
  ).toEqual([
    'CONFIRMED',
    'CREATED',
  ]);

  expect(result)
    .not.toHaveProperty('eligibilitySnapshot');

  expect(result)
    .not.toHaveProperty('accountId');
});

it('immediately confirms a zero-priced member tier in a paid event', async () => {
  const f = await registrationFixture({
    isFree: false,

    memberFee: '0.00',

    nonMemberFee: '20.00',
  });

  const student = await createStudent();

  await addActiveMembership(
    f.club.id,

    student.student.id,
  );

  const result =
    await registrationService().register(
      f.event.id,

      student.account.id,
    );

  expect(result).toMatchObject({
    tier: 'MEMBER',

    amountDue: '0.00',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',
  });

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: result.id,
      },
    }),
  ).toBe(0);
});

it('creates a paid pending registration without consuming an attendee seat', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const result =
    await registrationService().register(
      f.event.id,

      student.account.id,
    );

  expect(result).toMatchObject({
    participationType: 'ATTENDEE',

    generation: 1,

    tier: 'NON_MEMBER',

    status: 'PENDING_PAYMENT',

    paymentStatus: 'PENDING',

    amountDue: '20.00',

    currency: 'ILS',

    confirmedAt: null,
  });

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  expect(result.paymentDeadlineAt)
    .toBe(
      event.registrationDeadlineAt?.toISOString(),
    );

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: result.id,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: result.id,

        kind: 'CREATED',
      },
    }),
  ).toBe(1);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: result.id,

        kind: 'CONFIRMED',
      },
    }),
  ).toBe(0);
});

it('preserves the frozen registration quote after membership expiration', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const membership =
    await addActiveMembership(
      f.club.id,

      student.student.id,
    );

  const service = registrationService();

  const first =
    await service.register(
      f.event.id,

      student.account.id,
    );

  expect(first).toMatchObject({
    tier: 'MEMBER',

    amountDue: '10.00',

    status: 'PENDING_PAYMENT',

    generation: 1,
  });

  const storedBefore =
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        id: first.id,
      },
    });

  expect(storedBefore.eligibilitySnapshot)
    .not.toBeNull();

  await prisma.membership.update({
    where: {
      id: membership.id,
    },

    data: {
      expiresAt:
        new Date(Date.now() - 1000),
    },
  });

  const repeated =
    await service.register(
      f.event.id,

      student.account.id,
    );

  expect(repeated).toEqual(first);

  const storedAfter =
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        id: first.id,
      },
    });

  expect(storedAfter).toEqual(storedBefore);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: first.id,
      },
    }),
  ).toBe(1);
});


it('creates only one registration and one seat for concurrent requests by the same student', async () => {
  const f = await registrationFixture({
    isFree: true,
  });

  const student = await createStudent();

  const results = await Promise.all([
    registrationService().register(
      f.event.id,

      student.account.id,
    ),

    registrationService().register(
      f.event.id,

      student.account.id,
    ),
  ]);

  expect(results[0])
    .toEqual(results[1]);

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        accountId: student.account.id,
      },
    }),
  ).toBe(1);

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: results[0].id,
      },
    }),
  ).toBe(2);
});

it('allows only one concurrent free registration to claim the final attendee seat', async () => {
  const f = await registrationFixture({
    isFree: true,

    capacity: 1,
  });

  const first = await createStudent();

  const second = await createStudent();

  const results =
    await Promise.allSettled([
      registrationService().register(
        f.event.id,

        first.account.id,
      ),

      registrationService().register(
        f.event.id,

        second.account.id,
      ),
    ]);

  const successful =
    results.filter(
      result =>
        result.status === 'fulfilled',
    );

  const rejected =
    results.filter(
      result =>
        result.status === 'rejected',
    );

  expect(successful).toHaveLength(1);

  expect(rejected).toHaveLength(1);

  expect(rejected[0].reason)
    .toBeInstanceOf(ConflictException);

  expect(
    rejected[0].reason.getResponse(),
  ).toMatchObject({
    code: 'EVENT_FULL',
  });

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        participationType: 'ATTENDEE',
      },
    }),
  ).toBe(1);

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        participationType: 'ORGANIZER',

        status: 'CONFIRMED',
      },
    }),
  ).toBe(1);
});

it('allows independent free registrations when event capacity is unlimited', async () => {
  const f = await registrationFixture({
    isFree: true,

    capacity: null,
  });

  const students = [
    await createStudent(),

    await createStudent(),

    await createStudent(),
  ];

  const results =
    await Promise.all(
      students.map(student =>
        registrationService().register(
          f.event.id,

          student.account.id,
        ),
      ),
    );

  expect(results).toHaveLength(3);

  for (const result of results) {
    expect(result.status)
      .toBe('CONFIRMED');
  }

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(3);
});


it('rejects ordinary event registration by an effective organizer', async () => {
  const f = await registrationFixture();

  const before =
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId: f.admin.account.id,
        },
      },
    });

  await expect(
    registrationService().register(
      f.event.id,

      f.admin.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'ORGANIZER_PARTICIPATION',
    }),
  });

  const after =
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        id: before.id,
      },
    });

  expect(after).toEqual(before);

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: before.id,
      },
    }),
  ).toBe(0);
});

it('rejects new ordinary registration after confirmed attendees fill capacity', async () => {
  const f = await registrationFixture({
    isFree: true,

    capacity: 1,
  });

  const first = await createStudent();

  const second = await createStudent();

  await registrationService().register(
    f.event.id,

    first.account.id,
  );

  await expect(
    registrationService().register(
      f.event.id,

      second.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'EVENT_FULL',
    }),
  });

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(1);

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId: second.account.id,
        },
      },
    }),
  ).toBeNull();
});

it('rejects registration after the registration deadline passes', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      registrationDeadlineAt:
        new Date(Date.now() - 1000),
    },
  });

  await expect(
    registrationService().register(
      f.event.id,

      student.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'REGISTRATION_DEADLINE_PASSED',
    }),
  });

  expect(
    await confirmedAttendeeCount(
      f.event.id,
    ),
  ).toBe(0);

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        accountId: student.account.id,
      },
    }),
  ).toBe(0);
});

it('rejects new registration while an event is frozen for material revision', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      registrationFrozenAt:
        new Date(),
    },
  });

  await expect(
    registrationService().register(
      f.event.id,

      student.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'EVENT_REVISION_PENDING',
    }),
  });

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        accountId: student.account.id,
      },
    }),
  ).toBe(0);
});

it('rejects ordinary registration for an informational event', async () => {
  const f = await registrationFixture({
    isFree: true,

    registrationOpen: false,
  });

  const student = await createStudent();

  await expect(
    registrationService().register(
      f.event.id,

      student.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'EVENT_NOT_OPEN',
    }),
  });

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        participationType: 'ATTENDEE',
      },
    }),
  ).toBe(0);
});



  // ADD TESTS HERE
  //
it('creates a new registration generation with freshly evaluated pricing after cancellation', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const membership = await addActiveMembership(
    f.club.id,
    student.student.id,
  );

  const service = registrationService();

  const first = await service.register(
    f.event.id,
    student.account.id,
  );

  expect(first).toMatchObject({
    generation: 1,
    tier: 'MEMBER',
    amountDue: '10.00',
    status: 'PENDING_PAYMENT',
  });

  // Synthetic terminal registration fixture.
  await prisma.eventRegistration.update({
    where: {
      id: first.id,
    },
    data: {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      endReason: 'STUDENT_CANCELLED',
    },
  });

  await prisma.membership.update({
    where: {
      id: membership.id,
    },
    data: {
      expiresAt: new Date(Date.now() - 1000),
    },
  });

  const second = await service.register(
    f.event.id,
    student.account.id,
  );

  expect(second).toMatchObject({
    id: first.id,
    generation: 2,
    tier: 'NON_MEMBER',
    amountDue: '20.00',
    status: 'PENDING_PAYMENT',
    cancelledAt: null,
    endReason: null,
  });

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,
        accountId: student.account.id,
      },
    }),
  ).toBe(1);

  const history =
    await prisma.eventRegistrationHistory.findMany({
      where: {
        registrationId: first.id,
        kind: 'CREATED',
      },
      orderBy: {
        generation: 'asc',
      },
    });

  expect(history).toHaveLength(2);

  expect(history[0].generation).toBe(1);
  expect(history[1].generation).toBe(2);

  expect(history[0].snapshot).toMatchObject({
    amount: '10.00',
  });

  expect(history[1].snapshot).toMatchObject({
    amount: '20.00',
  });
});

it('prevents a new registration generation while a previous payment remains unresolved', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const service = registrationService();

  const first = await service.register(
    f.event.id,
    student.account.id,
  );

  const payment = await prisma.payment.create({
    data: {
      eventRegistrationId: first.id,
      eventRegistrationGeneration: 1,
      method: 'ONLINE',
      provider: 'SIMULATED',
      status: 'PROCESSING',
      amount: '20.00',
      currency: 'ILS',
    },
  });

  const cancelled =
    await prisma.eventRegistration.update({
      where: {
        id: first.id,
      },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        endReason: 'STUDENT_CANCELLED',
      },
    });

  await expect(
    service.register(
      f.event.id,
      student.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'PREVIOUS_PAYMENT_UNRESOLVED',
    }),
  });

  expect(
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        id: first.id,
      },
    }),
  ).toEqual(cancelled);

  expect(
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: payment.id,
      },
    }),
  ).toEqual(payment);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: first.id,
        generation: 2,
      },
    }),
  ).toBe(0);
});

it('prevents re-registration while captured funds remain subject to a required refund', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const service = registrationService();

  const first = await service.register(
    f.event.id,
    student.account.id,
  );

  const payment = await prisma.payment.create({
    data: {
      eventRegistrationId: first.id,
      eventRegistrationGeneration: 1,
      method: 'IN_PERSON',
      provider: 'MANUAL',
      status: 'CONFIRMED',
      amount: '20.00',
      currency: 'ILS',
      confirmedAt: new Date(),
      confirmedByAccountId: f.admin.account.id,
    },
  });

  await prisma.payment.update({
    where: {
      id: payment.id,
    },
    data: {
      status: 'REFUND_REQUIRED',
    },
  });

  const refund = await prisma.eventRefund.create({
    data: {
      paymentId: payment.id,
      registrationId: first.id,
      generation: 1,
      reason: 'VOLUNTARY',
      amount: '20.00',
      currency: 'ILS',
      method: 'IN_PERSON',
      status: 'REQUIRED',
      idempotencyKey: `s9-refund-${randomUUID()}`,
    },
  });

  const cancelled =
    await prisma.eventRegistration.update({
      where: {
        id: first.id,
      },
      data: {
        status: 'CANCELLED',
        paymentStatus: 'PAID',
        cancelledAt: new Date(),
        endReason: 'VOLUNTARY_WITHDRAWAL',
      },
    });

  await expect(
    service.register(
      f.event.id,
      student.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'PREVIOUS_PAYMENT_UNRESOLVED',
    }),
  });

  expect(
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        id: first.id,
      },
    }),
  ).toEqual(cancelled);

  expect(
    await prisma.eventRefund.findUniqueOrThrow({
      where: {
        id: refund.id,
      },
    }),
  ).toEqual(refund);
});

it('permanently invalidates unresolved online attempts when a zero-priced attendee fills capacity', async () => {
  const f = await registrationFixture({
    capacity: 1,
    memberFee: '0.00',
    nonMemberFee: '20.00',
  });

  const payingStudent = await createStudent();

  const freeStudent = await createStudent();

  await addActiveMembership(
    f.club.id,
    freeStudent.student.id,
  );

  const service = registrationService();

  const pending = await service.register(
    f.event.id,
    payingStudent.account.id,
  );

  expect(pending.status).toBe('PENDING_PAYMENT');

  const payment = await prisma.payment.create({
    data: {
      eventRegistrationId: pending.id,
      eventRegistrationGeneration: 1,
      method: 'ONLINE',
      provider: 'SIMULATED',
      status: 'PROCESSING',
      amount: '20.00',
      currency: 'ILS',
    },
  });

  const now = new Date();

  const deadline = new Date(
    pending.paymentDeadlineAt!,
  );

  const attempt = await prisma.paymentAttempt.create({
    data: {
      paymentId: payment.id,
      provider: 'SIMULATED',
      status: 'PROCESSING',
      idempotencyKey: `s9-capacity-${randomUUID()}`,
      initiatedAt: now,
      nominalDeadlineAt: deadline,
      processingGraceEndsAt: new Date(
        deadline.getTime() + 30 * 60 * 1000,
      ),
    },
  });

  expect(attempt.eventInvalidatedAt).toBeNull();

  const winner = await service.register(
    f.event.id,
    freeStudent.account.id,
  );

  expect(winner).toMatchObject({
    status: 'CONFIRMED',
    amountDue: '0.00',
    paymentStatus: 'NOT_REQUIRED',
  });

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(1);

  const invalidated =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attempt.id,
      },
    });

  expect(invalidated).toMatchObject({
    status: 'PROCESSING',
    eventInvalidationReason: 'CAPACITY_FILLED',
    eventRegistrationGeneration: 1,
  });

  expect(
    invalidated.eventInvalidatedAt,
  ).not.toBeNull();

  expect(
    await prisma.eventRefund.count({
      where: {
        paymentId: payment.id,
      },
    }),
  ).toBe(0);

  // Simulate the confirmed attendee releasing the seat.
  await prisma.eventRegistration.update({
    where: {
      id: winner.id,
    },
    data: {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      endReason: 'STUDENT_CANCELLED',
    },
  });

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(0);

  const preserved =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attempt.id,
      },
    });

  expect(preserved).toEqual(invalidated);

  await expect(
    prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },
      data: {
        eventInvalidatedAt: null,
        eventInvalidationReason: null,
      },
    }),
  ).rejects.toThrow();
});

it('allows multiple paid pending registrations without reserving attendee capacity', async () => {
  const f = await registrationFixture({
    capacity: 1,
  });

  const first = await createStudent();

  const second = await createStudent();

  const results = await Promise.all([
    registrationService().register(
      f.event.id,
      first.account.id,
    ),

    registrationService().register(
      f.event.id,
      second.account.id,
    ),
  ]);

  expect(results).toHaveLength(2);

  for (const result of results) {
    expect(result).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      amountDue: '20.00',
      confirmedAt: null,
    });
  }

  expect(
    await confirmedAttendeeCount(f.event.id),
  ).toBe(0);

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,
        participationType: 'ATTENDEE',
        status: 'PENDING_PAYMENT',
      },
    }),
  ).toBe(2);
});


it('rejects registration by a disabled student account', async () => {
  const f = await registrationFixture({
    isFree: true,
  });

  const student = await createStudent();

  await prisma.account.update({
    where: {
      id: student.account.id,
    },
    data: {
      status: 'DISABLED',
    },
  });

  await expect(
    registrationService().register(
      f.event.id,
      student.account.id,
    ),
  ).rejects.toBeInstanceOf(
    ForbiddenException,
  );

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,
        accountId: student.account.id,
      },
    }),
  ).toBe(0);
});



it('reports public capacity using only confirmed ordinary attendees', async () => {
  const f = await registrationFixture({
    capacity: 3,
    memberFee: '0.00',
    nonMemberFee: '20.00',
  });

  const freeStudent = await createStudent();
  const payingStudent = await createStudent();

  await addActiveMembership(
    f.club.id,
    freeStudent.student.id,
  );

  const service = registrationService();

  await service.register(
    f.event.id,
    freeStudent.account.id,
  );

  await service.register(
    f.event.id,
    payingStudent.account.id,
  );

  const events = new EventsService(prisma);

  const availability =
    await events.getAvailability(f.event.id);

  expect(availability).toMatchObject({
    capacity: 3,
    confirmedAttendeeCount: 1,
    remainingSeats: 2,
    registrationState: 'OPEN',
    frozen: false,
  });

  const event =
    await events.findOne(f.event.id);

  expect(event).toMatchObject({
    capacity: 3,
    confirmedAttendeeCount: 1,
    remainingSeats: 2,
    seatsLeft: 2,
    registrationState: 'OPEN',
  });

  expect(event).not.toHaveProperty('registrations');
  expect(event).not.toHaveProperty('_count');
  expect(event).not.toHaveProperty('meetingLink');
  expect(event).not.toHaveProperty('registrationFrozenAt');
  expect(event).not.toHaveProperty('cancelledAt');

  expect(Object.keys(availability).sort()).toEqual([
    'capacity',
    'confirmedAttendeeCount',
    'cutoffAt',
    'frozen',
    'registrationState',
    'remainingSeats',
  ]);
});

it('reports FULL when the last ordinary attendee seat is occupied', async () => {
  const f = await registrationFixture({
    isFree: true,
    capacity: 1,
  });

  const student = await createStudent();

  await registrationService().register(
    f.event.id,
    student.account.id,
  );

  const events = new EventsService(prisma);

  expect(
    await events.getAvailability(f.event.id),
  ).toMatchObject({
    capacity: 1,
    confirmedAttendeeCount: 1,
    remainingSeats: 0,
    registrationState: 'FULL',
    frozen: false,
  });
});

it('reports null remaining seats for unlimited-capacity events', async () => {
  const f = await registrationFixture({
    isFree: true,
    capacity: null,
  });

  const student = await createStudent();

  await registrationService().register(
    f.event.id,
    student.account.id,
  );

  const events = new EventsService(prisma);

  expect(
    await events.getAvailability(f.event.id),
  ).toMatchObject({
    capacity: null,
    confirmedAttendeeCount: 1,
    remainingSeats: null,
    registrationState: 'OPEN',
  });
});

it('reports frozen registration availability during a material revision', async () => {
  const f = await registrationFixture();

  await prisma.event.update({
    where: {
      id: f.event.id,
    },
    data: {
      registrationFrozenAt: new Date(),
    },
  });

  const events = new EventsService(prisma);

  expect(
    await events.getAvailability(f.event.id),
  ).toMatchObject({
    registrationState: 'FROZEN',
    frozen: true,
  });
});

it('includes actual capacity information in public and club event lists', async () => {
  const f = await registrationFixture({
    isFree: true,
    capacity: 5,
  });

  const student = await createStudent();

  await registrationService().register(
    f.event.id,
    student.account.id,
  );

  const events = new EventsService(prisma);

  const publicEvents = await events.findAll({
    period: 'upcoming',
  });

  const clubEvents = await events.findAll({
    clubId: f.club.id,
    period: 'upcoming',
  });

  const expected = {
    id: f.event.id,
    capacity: 5,
    confirmedAttendeeCount: 1,
    remainingSeats: 4,
    seatsLeft: 4,
    registrationState: 'OPEN',
  };

  expect(
    publicEvents.find(event => event.id === f.event.id),
  ).toMatchObject(expected);

  expect(
    clubEvents.find(event => event.id === f.event.id),
  ).toMatchObject(expected);
});

it('returns only registrations belonging to the authenticated student', async () => {
  const f = await registrationFixture({
    isFree: true,
  });

  const first = await createStudent();
  const second = await createStudent();

  const service = registrationService();

  const own = await service.register(
    f.event.id,
    first.account.id,
  );

  const other = await service.register(
    f.event.id,
    second.account.id,
  );

  const result = await service.findMyRegistrations(
    first.account.id,
    {},
  );

  expect(result).toHaveLength(1);

  expect(result[0]).toMatchObject({
    id: own.id,
    eventId: f.event.id,
    participationType: 'ATTENDEE',
    status: 'CONFIRMED',
    amountDue: '0.00',
    canCancel: true,
    canPay: false,
    canRequestWithdrawal: false,
  });

  expect(
    result.some(row => row.id === other.id),
  ).toBe(false);

  expect(result[0]).not.toHaveProperty('accountId');
  expect(result[0]).not.toHaveProperty('eligibilitySnapshot');

  expect(result[0].event).not.toHaveProperty('meetingLink');
});

it('allows the registration owner to retrieve details and denies another student', async () => {
  const f = await registrationFixture();

  const owner = await createStudent();
  const unrelated = await createStudent();

  const service = registrationService();

  const registration = await service.register(
    f.event.id,
    owner.account.id,
  );

  const detail = await service.findOwnRegistration(
    registration.id,
    owner.account.id,
  );

  expect(detail).toMatchObject({
    id: registration.id,
    eventId: f.event.id,
    generation: 1,
    status: 'PENDING_PAYMENT',
    paymentStatus: 'PENDING',
    amountDue: '20.00',
    canPay: true,
    canCancel: true,
    canRequestWithdrawal: false,
    withdrawalSummary: null,
    invitationAvailable: false,
  });

  expect(detail.event).toMatchObject({
    id: f.event.id,
  });

  await expect(
    service.findOwnRegistration(
      registration.id,
      unrelated.account.id,
    ),
  ).rejects.toBeInstanceOf(NotFoundException);
});


it('filters own registrations by status and period and supports pagination', async () => {
  const free = await registrationFixture({
    isFree: true,
  });

  const paid = await registrationFixture();

  const student = await createStudent();

  const service = registrationService();

  const confirmed = await service.register(
    free.event.id,
    student.account.id,
  );

  const pending = await service.register(
    paid.event.id,
    student.account.id,
  );

  const confirmedRows =
    await service.findMyRegistrations(
      student.account.id,
      {
        status: 'CONFIRMED',
      },
    );

  expect(
    confirmedRows.map(row => row.id),
  ).toEqual([confirmed.id]);

  const pendingRows =
    await service.findMyRegistrations(
      student.account.id,
      {
        status: 'PENDING_PAYMENT',
      },
    );

  expect(
    pendingRows.map(row => row.id),
  ).toEqual([pending.id]);

  const upcoming =
    await service.findMyRegistrations(
      student.account.id,
      {
        period: 'upcoming',
      },
    );

  expect(upcoming).toHaveLength(2);

  const past =
    await service.findMyRegistrations(
      student.account.id,
      {
        period: 'past',
      },
    );

  expect(past).toHaveLength(0);

  const firstPage =
    await service.findMyRegistrations(
      student.account.id,
      {
        page: 1,
        limit: 1,
      },
    );

  const secondPage =
    await service.findMyRegistrations(
      student.account.id,
      {
        page: 2,
        limit: 1,
      },
    );

  expect(firstPage).toHaveLength(1);
  expect(secondPage).toHaveLength(1);

  expect(firstPage[0].id)
    .not.toBe(secondPage[0].id);

  expect([
    firstPage[0].id,
    secondPage[0].id,
  ].sort()).toEqual([
    confirmed.id,
    pending.id,
  ].sort());

  await expect(
    service.findMyRegistrations(
      student.account.id,
      {
        page: 1,
      },
    ),
  ).rejects.toBeInstanceOf(BadRequestException);
});


it('returns organizer participation without ordinary attendee actions', async () => {
  const f = await registrationFixture();

  const service = registrationService();

  const registrations =
    await service.findMyRegistrations(
      f.admin.account.id,
      {
        participationType: 'ORGANIZER',
      },
    );

  const organizer = registrations.find(
    row => row.eventId === f.event.id,
  );

  expect(organizer).toMatchObject({
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
    amountDue: '0.00',
    canPay: false,
    canCancel: false,
    canRequestWithdrawal: false,
  });
});

it('denies registration retrieval after the student account is disabled', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const service = registrationService();

  const registration = await service.register(
    f.event.id,
    student.account.id,
  );

  await prisma.account.update({
    where: {
      id: student.account.id,
    },
    data: {
      status: 'DISABLED',
    },
  });

  await expect(
    service.findMyRegistrations(
      student.account.id,
      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);

  await expect(
    service.findOwnRegistration(
      registration.id,
      student.account.id,
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);
});

it('disables payment while capacity is full without cancelling the pending registration', async () => {
  const f = await registrationFixture({
    capacity: 1,
    memberFee: '0.00',
    nonMemberFee: '20.00',
  });

  const payingStudent = await createStudent();
  const freeStudent = await createStudent();

  await addActiveMembership(
    f.club.id,
    freeStudent.student.id,
  );

  const service = registrationService();

  const pending = await service.register(
    f.event.id,
    payingStudent.account.id,
  );

  await service.register(
    f.event.id,
    freeStudent.account.id,
  );

  const detail =
    await service.findOwnRegistration(
      pending.id,
      payingStudent.account.id,
    );

  expect(detail).toMatchObject({
    status: 'PENDING_PAYMENT',
    paymentStatus: 'PENDING',
    amountDue: '20.00',
    canPay: false,
    canCancel: true,
  });
});







it('allows the primary administrator to view participant details and frozen financial amounts', async () => {
  const f = await registrationFixture({
    capacity: 3,
  });

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const roster = await rosterService().findRoster(
    f.event.id,
    f.admin.account.id,
    {},
  );

  expect(roster).toMatchObject({
    eventId: f.event.id,

    access: 'PRIMARY_ADMIN',

    canViewFinancialDetails: true,

    summary: {
      capacity: 3,
      confirmedAttendeeCount: 0,
      remainingSeats: 3,
      confirmedOrganizerCount: 1,
      pendingAttendeeCount: 1,
      totalConfirmedParticipants: 1,
    },
  });

  const participant = roster.items.find(
    row => row.id === registration.id,
  );

  expect(participant).toMatchObject({
    participationType: 'ATTENDEE',

    status: 'PENDING_PAYMENT',

    paymentStatus: 'PENDING',

    amountDue: '20.00',

    currency: 'ILS',

    tier: 'NON_MEMBER',

    generation: 1,

    student: {
      fullName: student.student.fullName,

      universityId: student.student.universityId,
    },
  });

  expect(participant).not.toHaveProperty('accountId');
  expect(participant).not.toHaveProperty('eligibilitySnapshot');
  expect(participant).not.toHaveProperty('payments');
  expect(participant?.student).not.toHaveProperty('email');
  expect(participant?.student).not.toHaveProperty('passwordHash');
});

it('allows the current participating supervisor to view the roster without individual financial details', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const roster = await rosterService().findRoster(
    f.event.id,
    f.reviewer.account.id,
    {},
  );

  expect(roster).toMatchObject({
    access: 'SUPERVISOR',

    canViewFinancialDetails: false,
  });

  const participant = roster.items.find(
    row => row.id === registration.id,
  );

  expect(participant).toMatchObject({
    participationType: 'ATTENDEE',

    paymentStatus: 'PENDING',

    status: 'PENDING_PAYMENT',
  });

  expect(participant).not.toHaveProperty('amountDue');
  expect(participant).not.toHaveProperty('currency');
  expect(participant).not.toHaveProperty('tier');
  expect(participant).not.toHaveProperty('generation');
  expect(participant).not.toHaveProperty('eligibilitySnapshot');
});

it('allows Deanship to view the roster without individual financial details', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  await registrationService().register(
    f.event.id,
    student.account.id,
  );

  const roster = await rosterService().findRoster(
    f.event.id,
    f.admin.deanship.id,
    {},
  );

  expect(roster).toMatchObject({
    access: 'DEANSHIP',

    canViewFinancialDetails: false,
  });

  expect(roster.items).toHaveLength(2);

  for (const row of roster.items) {
    expect(row).not.toHaveProperty('amountDue');
    expect(row).not.toHaveProperty('currency');
    expect(row).not.toHaveProperty('tier');
    expect(row).not.toHaveProperty('generation');
  }
});

it('denies roster access to ordinary students even when registered for the event', async () => {
  const f = await registrationFixture({
    isFree: true,
  });

  const student = await createStudent();

  await registrationService().register(
    f.event.id,
    student.account.id,
  );

  await expect(
    rosterService().findRoster(
      f.event.id,
      student.account.id,
      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);
});

it('denies roster access to an administrator of an unrelated club', async () => {
  const f = await registrationFixture();

  const unrelated = await registrationFixture();

  await expect(
    rosterService().findRoster(
      f.event.id,
      unrelated.admin.account.id,
      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);
});

it('denies roster access after the primary administrator assignment is revoked', async () => {
  const f = await registrationFixture();

  await prisma.clubAdminAssignment.updateMany({
    where: {
      clubId: f.club.id,

      accountId: f.admin.account.id,

      revokedAt: null,
    },

    data: {
      revokedAt: new Date(),

      revokedById: f.admin.deanship.id,
    },
  });

  await expect(
    rosterService().findRoster(
      f.event.id,
      f.admin.account.id,
      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);

  const organizer =
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId: f.admin.account.id,
        },
      },
    });

  expect(organizer).toMatchObject({
    participationType: 'ORGANIZER',

    status: 'CONFIRMED',
  });
});


it('counts confirmed attendees and organizers separately in the participant roster', async () => {
  const f = await registrationFixture({
    capacity: 2,

    memberFee: '0.00',

    nonMemberFee: '20.00',
  });

  const freeStudent = await createStudent();

  const payingStudent = await createStudent();

  await addActiveMembership(
    f.club.id,
    freeStudent.student.id,
  );

  const service = registrationService();

  await service.register(
    f.event.id,
    freeStudent.account.id,
  );

  await service.register(
    f.event.id,
    payingStudent.account.id,
  );

  const roster = await rosterService().findRoster(
    f.event.id,
    f.admin.account.id,
    {},
  );

  expect(roster.summary).toEqual({
    capacity: 2,

    confirmedAttendeeCount: 1,

    remainingSeats: 1,

    confirmedOrganizerCount: 1,

    pendingAttendeeCount: 1,

    totalConfirmedParticipants: 2,
  });

  expect(roster.total).toBe(3);

  expect(roster.items).toHaveLength(3);
});


it('filters the roster by participation type and status without changing event-wide counts', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  const service = rosterService();

  const attendees = await service.findRoster(
    f.event.id,
    f.admin.account.id,
    {
      participationType: 'ATTENDEE',

      status: 'PENDING_PAYMENT',
    },
  );

  expect(attendees.total).toBe(1);

  expect(
    attendees.items.map(row => row.id),
  ).toEqual([registration.id]);

  const organizers = await service.findRoster(
    f.event.id,
    f.admin.account.id,
    {
      participationType: 'ORGANIZER',

      status: 'CONFIRMED',
    },
  );

  expect(organizers.total).toBe(1);

  expect(organizers.items[0]).toMatchObject({
    participationType: 'ORGANIZER',

    status: 'CONFIRMED',
  });

  expect(organizers.summary).toEqual(
    attendees.summary,
  );
});

it('supports roster search using a student university ID', async () => {
  const f = await registrationFixture();

  const first = await createStudent();

  const second = await createStudent();

  const service = registrationService();

  const target = await service.register(
    f.event.id,
    first.account.id,
  );

  await service.register(
    f.event.id,
    second.account.id,
  );

  const roster = await rosterService().findRoster(
    f.event.id,
    f.admin.account.id,
    {
      search: first.student.universityId,
    },
  );

  expect(roster.total).toBe(1);

  expect(roster.items[0]).toMatchObject({
    id: target.id,

    student: {
      universityId: first.student.universityId,
    },
  });
});

it('paginates participant roster rows without duplicates and preserves total counts', async () => {
  const f = await registrationFixture({
    isFree: true,
  });

  const first = await createStudent();

  const second = await createStudent();

  const registration = registrationService();

  await registration.register(
    f.event.id,
    first.account.id,
  );

  await registration.register(
    f.event.id,
    second.account.id,
  );

  const service = rosterService();

  const firstPage = await service.findRoster(
    f.event.id,
    f.admin.account.id,
    {
      page: 1,

      limit: 2,
    },
  );

  const secondPage = await service.findRoster(
    f.event.id,
    f.admin.account.id,
    {
      page: 2,

      limit: 2,
    },
  );

  expect(firstPage.total).toBe(3);

  expect(secondPage.total).toBe(3);

  expect(firstPage.items).toHaveLength(2);

  expect(secondPage.items).toHaveLength(1);

  const ids = [
    ...firstPage.items,

    ...secondPage.items,
  ].map(row => row.id);

  expect(new Set(ids).size).toBe(3);

  expect(firstPage.summary).toEqual(
    secondPage.summary,
  );
});



it('denies participant roster access to a disabled administrator account', async () => {
  const f = await registrationFixture();

  await prisma.account.update({
    where: {
      id: f.admin.account.id,
    },

    data: {
      status: 'DISABLED',
    },
  });

  await expect(
    rosterService().findRoster(
      f.event.id,
      f.admin.account.id,
      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);
});




it('allows an accepted collaborator administrator to view the roster without individual financial details', async () => {
  const f = await registrationFixture();

  const collaborator = await registrationFixture();

  const student = await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,
      student.account.id,
    );

  await approveNewOrganizerCollaboration(
  f,
  collaborator.club,
  collaborator.admin,
);


  const roster = await rosterService().findRoster(
    f.event.id,

    collaborator.admin.account.id,

    {},
  );

  expect(roster).toMatchObject({
    access: 'COLLABORATOR_ADMIN',

    canViewFinancialDetails: false,
  });

  const participant = roster.items.find(
    row => row.id === registration.id,
  );

  expect(participant).toMatchObject({
    participationType: 'ATTENDEE',

    status: 'PENDING_PAYMENT',

    paymentStatus: 'PENDING',
  });

  expect(participant).not.toHaveProperty('amountDue');
  expect(participant).not.toHaveProperty('currency');
  expect(participant).not.toHaveProperty('tier');
  expect(participant).not.toHaveProperty('generation');
  expect(participant).not.toHaveProperty('eligibilitySnapshot');

  expect(roster.summary.confirmedOrganizerCount)
    .toBe(2);
});


it('denies roster access to pending collaborators and collaborators with outdated consent', async () => {
  const f = await registrationFixture();

  const collaborator = await registrationFixture();

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  const collaboration =
    await prisma.eventClub.create({
      data: {
        eventId: f.event.id,

        clubId: collaborator.club.id,

        status: 'PENDING',

        invitedByAccountId: f.admin.account.id,
      },
    });

  const service = rosterService();

  await expect(
    service.findRoster(
      f.event.id,

      collaborator.admin.account.id,

      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);

  await prisma.eventClub.update({
    where: {
      id: collaboration.id,
    },

    data: {
      status: 'ACCEPTED',

      acceptedRevision: event.revision,
    },
  });

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      revision: {
        increment: 1,
      },
    },
  });

  await expect(
    service.findRoster(
      f.event.id,

      collaborator.admin.account.id,

      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);
});

it('denies participant roster access to an unrelated supervisor', async () => {
  const f = await registrationFixture();

  const unrelated = await registrationFixture();

  await expect(
    rosterService().findRoster(
      f.event.id,

      unrelated.reviewer.account.id,

      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);
});

it('removes roster access from a former supervisor and grants access to the newly assigned supervisor', async () => {
  const f = await registrationFixture();

  const replacement = await registrationFixture();

  const service = rosterService();

  const before = await service.findRoster(
    f.event.id,

    f.reviewer.account.id,

    {},
  );

  expect(before.access).toBe('SUPERVISOR');

  const replacementClub =
    await prisma.club.findUniqueOrThrow({
      where: {
        id: replacement.club.id,
      },

      select: {
        supervisorId: true,
      },
    });

  expect(replacementClub.supervisorId)
    .not.toBeNull();

  await prisma.club.update({
    where: {
      id: f.club.id,
    },

    data: {
      supervisorId: replacementClub.supervisorId,
    },
  });

  await expect(
    service.findRoster(
      f.event.id,

      f.reviewer.account.id,

      {},
    ),
  ).rejects.toBeInstanceOf(ForbiddenException);

  const after = await service.findRoster(
    f.event.id,

    replacement.reviewer.account.id,

    {},
  );

  expect(after).toMatchObject({
    access: 'SUPERVISOR',

    canViewFinancialDetails: false,
  });
});



it('allows ordinary attendee registration after a late board appointment', async () => {  const f = await registrationFixture();

  const student = await createStudent();

  await addActiveMembership(
    f.club.id,
    student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,

      studentId: student.student.id,

      position: 'Board Member',

      startDate: getLocalBoardDate(
        new Date(),
      ),
    },
  });

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: f.event.id,

          accountId: student.account.id,
        },
      },
    }),
  ).toBeNull();

 await registrationService().register(
  f.event.id,
  student.account.id,
);

const registration =
  await prisma.eventRegistration.findUniqueOrThrow({
    where: {
      eventId_accountId: {
        eventId: f.event.id,
        accountId: student.account.id,
      },
    },
  });

expect(registration).toMatchObject({
  participationType: 'ATTENDEE',
  status: 'PENDING_PAYMENT',
  paymentStatus: 'PENDING',
  quotedTier: 'MEMBER',
});

expect(
  registration.amountDue.toFixed(2),
).toBe('10.00');
});


it('does not create organizer participation when retrieving the registration list of a late board member', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  await addActiveMembership(
    f.club.id,
    student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,
      studentId: student.student.id,
      position: 'Board Member',
      startDate: getLocalBoardDate(new Date()),
    },
  });

  const registrations =
    await registrationService().findMyRegistrations(
      student.account.id,
      {
        participationType: 'ORGANIZER',
        status: 'CONFIRMED',
      },
    );

  expect(registrations).toHaveLength(0);

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: f.event.id,
          accountId: student.account.id,
        },
      },
    }),
  ).toBeNull();
});


it('preserves confirmed organizer participation in the student registration list after board qualification ends', async () => {
  const f = await registrationFixture();

  await prisma.boardAppointment.updateMany({
    where: {
      clubId: f.club.id,
      student: {
        account: {
          id: f.admin.account.id,
        },
      },
      endedAt: null,
    },
    data: {
      endedAt: new Date(),
    },
  });

  const service = registrationService();

  const confirmed = await service.findMyRegistrations(
    f.admin.account.id,
    {
      participationType: 'ORGANIZER',
      status: 'CONFIRMED',
    },
  );

  expect(
    confirmed.find(
      row => row.eventId === f.event.id,
    ),
  ).toMatchObject({
    participationType: 'ORGANIZER',
    status: 'CONFIRMED',
    amountDue: '0.00',
    canPay: false,
    canCancel: false,
    canRequestWithdrawal: false,
  });

  const cancelled = await service.findMyRegistrations(
    f.admin.account.id,
    {
      participationType: 'ORGANIZER',
      status: 'CANCELLED',
    },
  );

  expect(
    cancelled.some(
      row => row.eventId === f.event.id,
    ),
  ).toBe(false);
});






it('exports the authorized primary administrator roster with financial fields', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  await registrationService().register(
    f.event.id,

    student.account.id,
  );

  const csv = await rosterService().exportRosterCsv(
    f.event.id,

    f.admin.account.id,

    {
      participationType: 'ATTENDEE',
    },
  );

  expect(csv).toContain('"Student Name"');

  expect(csv).toContain('"Amount Due"');

  expect(csv).toContain('"20.00"');

  expect(csv).toContain(
    student.student.universityId,
  );

  expect(csv).not.toContain(
    student.account.id,
  );

  expect(csv).not.toContain(
    student.account.email,
  );

  expect(csv).not.toContain('eligibilitySnapshot');

  expect(csv).not.toContain('meetingLink');
});

it('excludes individual financial information from supervisor and Deanship CSV exports', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  await registrationService().register(
    f.event.id,

    student.account.id,
  );

  for (const accountId of [
    f.reviewer.account.id,

    f.admin.deanship.id,
  ]) {
    const csv =
      await rosterService().exportRosterCsv(
        f.event.id,

        accountId,

        {},
      );

    expect(csv).toContain(
      student.student.universityId,
    );

    expect(csv).not.toContain('"Amount Due"');

    expect(csv).not.toContain('"Currency"');

    expect(csv).not.toContain('"Tier"');

    expect(csv).not.toContain('"20.00"');
  }
});

it('denies roster CSV export to an ordinary registered student', async () => {
  const f = await registrationFixture();

  const student = await createStudent();

  await registrationService().register(
    f.event.id,

    student.account.id,
  );

  await expect(
    rosterService().exportRosterCsv(
      f.event.id,

      student.account.id,

      {},
    ),
  ).rejects.toBeInstanceOf(
    ForbiddenException,
  );
});


it('supersedes a pending attendee withdrawal request when the student becomes an organizer', async () => {
  const f =
    await registrationFixture();

  const student =
    await createStudent();

  const registration =
    await registrationService().register(
      f.event.id,

      student.account.id,
    );

  const withdrawal =
    await prisma.eventWithdrawalRequest.create({
      data: {
        registrationId: registration.id,

        generation: registration.generation,

        requestedById: student.account.id,

        kind: 'VOLUNTARY',

        status: 'REQUESTED',

        deadlineAt:
          new Date(Date.now() + DAY_MS),
      },
    });
    await convertAttendeeThroughCollaboration(
      f,
      student.student.id,
    );
  const result =
    await registrationService()
      .findOwnRegistration(
        registration.id,

        student.account.id,
      );

  expect(result).toMatchObject({
    participationType: 'ORGANIZER',

    generation: registration.generation + 1,

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',

    canRequestWithdrawal: false,
  });

  const storedWithdrawal =
    await prisma.eventWithdrawalRequest.findUniqueOrThrow({
      where: {
        id: withdrawal.id,
      },
    });

  expect(storedWithdrawal.status)
    .toBe('SUPERSEDED');

  expect(storedWithdrawal.generation)
    .toBe(registration.generation);
});



  describe('Sprint 9E-A/B - withdrawals and cash refunds', () => {
    let withdrawals: EventWithdrawalsService;
    let refunds: EventRefundsService;

    beforeEach(() => {
      const lifecycle = new EventRegistrationLifecycleService();
      const organizers = createOrganizerParticipationService();
      const { provider } = eventOnlinePaymentServices();
      const onlineRefunds = new EventOnlineRefundsService(
        prisma,
        new ConfigService({ NODE_ENV: 'test', ENABLE_PAYMENT_SIMULATION: 'true' }),
        adminService,
        provider,
      );
      withdrawals = new EventWithdrawalsService(prisma, lifecycle, adminService, onlineRefunds);
      refunds = new EventRefundsService(prisma, adminService, lifecycle);
    });

    async function paid() {
      const f = await registrationFixture({ capacity: 1 });
      const attendee = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(
        f.admin.account.id, f.event.id, attendee.payment.id,
      );
      return { ...f, ...attendee };
    }

    async function approved(f: Awaited<ReturnType<typeof paid>>) {
      const withdrawal = await withdrawals.requestWithdrawal(f.registration.id, f.student.account.id);
      await withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, 'APPROVE');
      const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: f.payment.id } });
      return { withdrawal, refund };
    }

    function state(id: string) {
      return prisma.eventRegistration.findUniqueOrThrow({
        where: { id },
        include: {
          history: { orderBy: { id: 'asc' } },
          payments: { orderBy: { id: 'asc' }, include: { attempts: { orderBy: { id: 'asc' } } } },
          refunds: { orderBy: { id: 'asc' } },
          withdrawalRequests: { orderBy: { id: 'asc' } },
          invitations: { orderBy: { id: 'asc' } },
        },
      });
    }

    async function invite(eventId: string, registrationId: string, generation: number) {
      return prisma.eventInvitation.findFirstOrThrow({
        where: { eventId, registrationId, generation, kind: 'QR', revokedAt: null },
      });
    }

    it('T26/T27/T33/T34 cancels a full, frozen free registration once, then re-registers at a fresh quote', async () => {
      const f = await registrationFixture({ isFree: true, capacity: 1 });
      const student = await createStudent();
      const member = await addActiveMembership(f.club.id, student.student.id);
      const first = await registrationService().register(f.event.id, student.account.id);
      const invitation = await invite(f.event.id, first.id, first.generation);
      await prisma.event.update({
        where: { id: f.event.id },
        data: { registrationFrozenAt: new Date() },
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);

      const cancel = () => withdrawals.cancelRegistration(first.id, student.account.id);
      const results = await Promise.all([cancel(), cancel()]);
      expect(results[0]).toEqual(results[1]);
      expect(await cancel()).toEqual(results[0]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      const cancelled = await state(first.id);
      expect(cancelled).toMatchObject({ status: 'CANCELLED', generation: 1, endReason: 'STUDENT_CANCELLED' });
      expect(cancelled.history.filter(row => row.kind === 'CANCELLED')).toEqual([
        expect.objectContaining({ generation: 1, actorId: student.account.id, reason: 'STUDENT_CANCELLED' }),
      ]);
      expect(cancelled.invitations).toEqual([
        expect.objectContaining({ id: invitation.id, revokedAt: cancelled.cancelledAt }),
      ]);
      expect(await prisma.membership.findUniqueOrThrow({ where: { id: member.id } })).toEqual(member);

      await prisma.event.update({
        where: { id: f.event.id },
        data: { registrationFrozenAt: null, isFree: false, memberFee: '15.00', nonMemberFee: '25.00' },
      });
      const next = await registrationService().register(f.event.id, student.account.id);
      expect(next).toMatchObject({ id: first.id, generation: 2, amountDue: '15.00', status: 'PENDING_PAYMENT' });
      const current = await state(first.id);
      expect(current.history.filter(row => row.generation === 1)).toEqual(cancelled.history);
      expect(current.eligibilitySnapshot).not.toEqual(cancelled.eligibilitySnapshot);
    });

    it('T26 terminalizes awaiting cash while retaining the payment record', async () => {
      const f = await registrationFixture();
      const { student, registration, payment } = await createPendingCashAttendee(f.event.id);
      const before = await state(registration.id);
      await withdrawals.cancelRegistration(registration.id, student.account.id);
      expect(await state(registration.id)).toMatchObject({
        status: 'CANCELLED', paymentStatus: 'FAILED',
        payments: [{ ...before.payments[0], id: payment.id, status: 'EXPIRED', updatedAt: expect.any(Date) }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it.each(['INITIATED', 'PROCESSING', 'UNKNOWN', 'FAILED'] as const)(
      'T26/T27 preserves online evidence and handles an attempt in %s',
      async status => {
        const f = await registrationFixture();
        const student = await createStudent();
        const registration = await registrationService().register(f.event.id, student.account.id);
        const { online } = eventOnlinePaymentServices();
        const result = await online.initiateOnlinePayment(student.account.id, registration.id);
        await prisma.paymentAttempt.update({
          where: { id: result.attemptId },
          data: { status, ...(status === 'FAILED' ? { resolvedAt: new Date(), failureCode: 'TEST_DECLINED' } : {}) },
        });
        if (status === 'FAILED') {
          await prisma.payment.update({ where: { id: result.payment.id }, data: { status: 'FAILED' } });
          await prisma.eventRegistration.update({ where: { id: registration.id }, data: { paymentStatus: 'FAILED' } });
        }
        const before = await state(registration.id);
        if (status === 'FAILED') {
          await withdrawals.cancelRegistration(registration.id, student.account.id);
          const after = await state(registration.id);
          expect(after.status).toBe('CANCELLED');
          expect(after.payments).toEqual(before.payments);
        } else {
          await expect(withdrawals.cancelRegistration(registration.id, student.account.id))
            .rejects.toBeInstanceOf(ConflictException);
          expect(await state(registration.id)).toEqual(before);
        }
        expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      },
    );

    it('T27 denies ordinary cancellation of paid and organizer registrations and denies other owners', async () => {
      const f = await paid();
      const outsider = await createStudent();
      const organizer = await prisma.eventRegistration.findFirstOrThrow({
        where: { eventId: f.event.id, accountId: f.admin.account.id, participationType: 'ORGANIZER' },
      });
      const before = await state(f.registration.id);
      const organizerBefore = await state(organizer.id);
      await expect(withdrawals.cancelRegistration(f.registration.id, f.student.account.id))
        .rejects.toBeInstanceOf(ConflictException);
      await expect(withdrawals.cancelRegistration(f.registration.id, outsider.account.id))
        .rejects.toBeInstanceOf(NotFoundException);
      await expect(withdrawals.cancelRegistration(organizer.id, f.admin.account.id))
        .rejects.toBeInstanceOf(ConflictException);
      await prisma.account.update({ where: { id: f.student.account.id }, data: { status: 'DISABLED' } });
      await expect(withdrawals.cancelRegistration(f.registration.id, f.student.account.id))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(await state(f.registration.id)).toEqual(before);
      expect(await state(organizer.id)).toEqual(organizerBefore);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it.each(['registrationDeadlineAt', 'startsAt'] as const)(
      'T27 rejects cancellation after %s without changing participation',
      async field => {
        const f = await registrationFixture({ isFree: true, capacity: 1 });
        const student = await createStudent();
        const registration = await registrationService().register(f.event.id, student.account.id);
        const [[clock], before] = await Promise.all([
          prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`,
          state(registration.id),
        ]);
        await prisma.event.update({
          where: { id: f.event.id },
          data: field === 'startsAt'
            ? { startsAt: clock.now, registrationDeadlineAt: clock.now }
            : { registrationDeadlineAt: clock.now },
        });
        await expect(withdrawals.cancelRegistration(registration.id, student.account.id))
          .rejects.toBeInstanceOf(ConflictException);
        expect(await state(registration.id)).toEqual(before);
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      },
    );

    it('T28/T34 deduplicates simultaneous requests and approvals and retains the paid seat', async () => {
      const f = await paid();
      const before = await state(f.registration.id);
      const deadline = new Date(Date.now() + DAY_MS);
      await prisma.event.update({ where: { id: f.event.id }, data: { registrationDeadlineAt: deadline } });
      const submit = () => withdrawals.requestWithdrawal(f.registration.id, f.student.account.id, 'Schedule conflict');
      const requests = await Promise.all([submit(), submit()]);
      expect(requests[0].id).toBe(requests[1].id);
      expect((await submit()).id).toBe(requests[0].id);
      const requested = await state(f.registration.id);
      expect(requested.withdrawalRequests).toEqual([expect.objectContaining({
        generation: 1, deadlineAt: deadline, status: 'REQUESTED', requestedById: f.student.account.id,
      })]);
      expect(requested.payments).toEqual(before.payments);
      expect(requested.refunds).toHaveLength(0);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);

      const approve = () => withdrawals.decideWithdrawal(f.event.id, requests[0].id, f.admin.account.id, 'APPROVE');
      await Promise.all([approve(), approve()]);
      await approve();
      const after = await state(f.registration.id);
      expect(after).toMatchObject({ status: 'CONFIRMED', generation: 1, paymentStatus: 'PAID' });
      expect(after.history).toEqual(before.history);
      expect(after.payments).toEqual(before.payments);
      expect(after.withdrawalRequests).toEqual([expect.objectContaining({
        status: 'APPROVED', decidedById: f.admin.account.id,
      })]);
      expect(after.refunds).toEqual([expect.objectContaining({
        paymentId: f.payment.id, amount: before.payments[0].amount, currency: before.payments[0].currency,
        generation: 1, withdrawalRequestId: requests[0].id, status: 'REQUIRED',
      })]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it.each(['APPROVE', 'DECLINE'] as const)('T28 rejects late %s decisions', async decision => {
      const f = await paid();
      const withdrawal = await withdrawals.requestWithdrawal(f.registration.id, f.student.account.id);
      await moveEventPaymentDeadline(f.event.id, new Date(Date.now() - 1000));
      const before = await state(f.registration.id);
      await expect(withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, decision))
        .rejects.toBeInstanceOf(ConflictException);
      expect(await state(f.registration.id)).toEqual({
        ...before,
        withdrawalRequests: [{ ...before.withdrawalRequests[0], status: 'EXPIRED', updatedAt: expect.any(Date) }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('T28/T34 serializes approval racing decline with one decision and no seat release', async () => {
      const f = await paid();
      const withdrawal = await withdrawals.requestWithdrawal(f.registration.id, f.student.account.id);
      const before = await state(f.registration.id);
      const decide = (decision: 'APPROVE' | 'DECLINE') =>
        withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, decision);
      const outcomes = await Promise.allSettled([decide('APPROVE'), decide('DECLINE')]);
      expect(outcomes.filter(outcome => outcome.status === 'fulfilled')).toHaveLength(1);
      expect(outcomes).toContainEqual({ status: 'rejected', reason: expect.any(ConflictException) });
      const after = await state(f.registration.id);
      const approved = outcomes[0].status === 'fulfilled';
      expect(after.withdrawalRequests[0].status).toBe(approved ? 'APPROVED' : 'DECLINED');
      expect(after.refunds).toHaveLength(approved ? 1 : 0);
      expect(after).toMatchObject({ generation: 1, status: 'CONFIRMED', paymentStatus: 'PAID' });
      expect(after.payments).toEqual(before.payments);
      expect(after.history).toEqual(before.history);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await expect(decide(approved ? 'DECLINE' : 'APPROVE')).rejects.toBeInstanceOf(ConflictException);
      expect(await state(f.registration.id)).toEqual(after);
    });

    it('T29/T33/T34 settles cash once across two admins and safely races re-registration', async () => {
      const f = await paid();
      const second = await createAdmin(f.club.id, 'SECOND_ADMIN');
      const member = await addActiveMembership(f.club.id, f.student.student.id);
      const { refund, withdrawal } = await approved(f);
      const invitation = await invite(f.event.id, f.registration.id, f.registration.generation);
      const settle = (actorId: string) => refunds.confirmCashRefund(f.event.id, refund.id, actorId);
      const before = await state(f.registration.id);
      const [first, other, registration] = await Promise.allSettled([
        settle(f.admin.account.id), settle(second.account.id),
        registrationService().register(f.event.id, f.student.account.id),
      ]);
      expect(first.status).toBe('fulfilled');
      expect(other.status).toBe('fulfilled');
      if (first.status !== 'fulfilled' || other.status !== 'fulfilled') throw new Error('Expected both refund calls to return');
      const completionResults = [
        first.value.alreadyCompleted,
        other.value.alreadyCompleted,
      ];

      expect(completionResults.filter(value => value === true)).toHaveLength(1);
      expect(completionResults.filter(value => value === false)).toHaveLength(1);
      const winner = first.value.alreadyCompleted ? second.account.id : f.admin.account.id;
      const completedAt = first.value.completedAt;
      expect(completedAt).toBeInstanceOf(Date);
      expect(other.value.completedAt).toEqual(completedAt);
      expect(first.value.completedById).toBe(winner);
      expect(other.value.completedById).toBe(winner);
      const after = await state(f.registration.id);
      expect(after.refunds).toEqual([expect.objectContaining({
        id: refund.id, status: 'COMPLETED', completedById: winner, completedAt,
      })]);
      expect(after.withdrawalRequests).toEqual([expect.objectContaining({
        id: withdrawal.id, status: 'COMPLETED', completedAt,
      })]);
      expect(after.payments).toEqual([expect.objectContaining({ id: f.payment.id, status: 'REFUNDED' })]);
      expect(after.invitations).toEqual([expect.objectContaining({ id: invitation.id, revokedAt: completedAt })]);
      expect(after.history).toEqual(expect.arrayContaining(before.history));
      expect(after.history.filter(row => row.kind === 'CANCELLED')).toEqual([
        expect.objectContaining({ generation: 1, actorId: winner, reason: 'VOLUNTARY_WITHDRAWAL' }),
      ]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      if (registration.status === 'fulfilled') {
        // An early register call may return the still-confirmed first generation.
        expect(registration.value.id).toBe(f.registration.id);
      } else {
        expect(registration.reason).toBeInstanceOf(ConflictException);
      }
      const next = await registrationService().register(f.event.id, f.student.account.id);
      expect(next).toMatchObject({ id: f.registration.id, generation: 2, status: 'PENDING_PAYMENT', amountDue: '10.00' });
      const newState = await state(f.registration.id);
      expect(await settle(second.account.id)).toMatchObject({ alreadyCompleted: true, completedById: winner, completedAt });
      expect(await state(f.registration.id)).toEqual(newState);
      expect(await prisma.membership.findUniqueOrThrow({ where: { id: member.id } })).toEqual(member);
    });

    it.each(['amount', 'method', 'deadline'] as const)(
      'T29 refuses a refund with invalid %s evidence and reports it as uncollectable',
      async field => {
        const f = await paid();
        const { refund } = await approved(f);
        const beforeList = await refunds.listRefunds(f.event.id, f.admin.account.id, {
          page: 1, limit: 1, status: 'REQUIRED', method: 'IN_PERSON',
        });
        expect(beforeList.refunds).toEqual([expect.objectContaining({ id: refund.id, canConfirmCash: true })]);
        if (field === 'deadline') {
          await moveEventPaymentDeadline(f.event.id, new Date(Date.now() - 1000));
        } else {
          const data = { amount: { amount: '19.00' }, method: { method: 'ONLINE' as const } };
          await prisma.eventRefund.update({ where: { id: refund.id }, data: data[field] });
        }
        const before = await state(f.registration.id);
        await expect(refunds.confirmCashRefund(f.event.id, refund.id, f.admin.account.id)).rejects.toBeInstanceOf(ConflictException);
        expect(await state(f.registration.id)).toEqual(before);
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
        const listing = await refunds.listRefunds(f.event.id, f.admin.account.id, { page: 1, limit: 1 });
        expect(listing.refunds).toEqual([expect.objectContaining({ id: refund.id, canConfirmCash: false })]);
      },
    );

    describe('authenticated HTTP', () => {
      let app: INestApplication;
      const authorization = async (accountId: string, role = 'STUDENT') => {
        const secret = app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET');
        const token = await new JwtService().signAsync(
          { sub: accountId, role, purpose: 'access' }, { secret, expiresIn: '5m' },
        );
        return `Bearer ${token}`;
      };
      const http = () => request(app.getHttpServer());

      beforeAll(async () => {
        const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
        app = trackTestDatabaseResource(module.createNestApplication({ logger: false }), application => application.close());
        app.useGlobalPipes(new ValidationPipe({
          whitelist: true, forbidNonWhitelisted: true, transform: true,
        }));
        await app.init();
      });

      afterAll(async () => {
        await closeTestDatabaseResource(app);
      });

      it('enforces authentication, role, ownership and request validation on all six Sprint 9E routes', async () => {
        const f = await paid();
        const { refund, withdrawal } = await approved(f);
        const unrelated = await createStudent();
        const student = await authorization(f.student.account.id);
        const admin = await authorization(f.admin.account.id);
        const outsider = await authorization(unrelated.account.id);
        const staff = await authorization(f.admin.deanship.id, 'DEANSHIP');
        const base = `/events/${f.event.id}`;
        const registration = `/event-registrations/${f.registration.id}`;
        const decision = `${base}/withdrawals/${withdrawal.id}/decision`;
        const confirm = `${base}/refunds/${refund.id}/confirm-cash`;
        const routes = [
          () => http().post(`${registration}/cancel`).send({}),
          () => http().post(`${registration}/withdrawals`).send({}),
          () => http().get(`${base}/withdrawals`),
          () => http().patch(decision).send({ decision: 'APPROVE' }),
          () => http().get(`${base}/refunds`),
          () => http().post(confirm).send({ confirmed: true }),
        ];
        const before = await state(f.registration.id);
        for (const route of routes) {
          await route().expect(401);
          await route().set('Authorization', 'Bearer invalid').expect(401);
          await route().set('Authorization', staff).expect(403);
        }
        for (const [index, route] of routes.entries()) {
          await route().set('Authorization', outsider).expect(index < 2 ? 404 : 403);
        }

        await http().post('/event-registrations/bad/cancel').set('Authorization', student).send({}).expect(400);
        await http().post('/event-registrations/bad/withdrawals').set('Authorization', student).send({}).expect(400);
        await http().patch(`${base}/withdrawals/bad/decision`).set('Authorization', admin).send({ decision: 'APPROVE' }).expect(400);
        await http().post(`${base}/refunds/bad/confirm-cash`).set('Authorization', admin).send({ confirmed: true }).expect(400);
        await http().get('/events/bad/withdrawals').set('Authorization', admin).expect(400);
        await http().get('/events/bad/refunds').set('Authorization', admin).expect(400);

        await http().post(`${registration}/cancel`).set('Authorization', student).send({ actorId: unrelated.account.id }).expect(400);
        for (const body of [{ generation: 2 }, { reason: 'x'.repeat(1001) }]) {
          await http().post(`${registration}/withdrawals`).set('Authorization', student).send(body).expect(400);
        }
        for (const body of [
          { decision: 'MAYBE' }, { decision: 'APPROVE', note: 'x'.repeat(1001) },
          { decision: 'APPROVE', decidedById: unrelated.account.id },
        ]) {
          await http().patch(decision).set('Authorization', admin).send(body).expect(400);
        }
        for (const body of [{}, { confirmed: false }, { confirmed: 'true' }, { confirmed: true, amount: '0.01' }]) {
          await http().post(confirm).set('Authorization', admin).send(body).expect(400);
        }
        for (const resource of ['withdrawals', 'refunds']) {
          for (const query of [{ status: 'BAD' }, { page: '0' }, { limit: '101' }, { includePrivate: 'true' }]) {
            await http().get(`${base}/${resource}`).set('Authorization', admin).query(query).expect(400);
          }
        }
        await http().get(`${base}/refunds`).set('Authorization', admin).query({ method: 'BAD' }).expect(400);
        expect(await state(f.registration.id)).toEqual(before);
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      });

      it('T28/T29 lists filtered, paginated and event-scoped records without provider evidence', async () => {
        const f = await paid();
        const unrelated = await paid();
        const { refund, withdrawal } = await approved(f);
        const foreign = await approved(unrelated);
        const providerRef = randomUUID();
        const idempotencyKey = randomUUID();
        await prisma.eventRefund.update({
          where: { id: refund.id }, data: { providerRefundRef: providerRef, idempotencyKey },
        });
        const auth = await authorization(f.admin.account.id);
        const base = `/events/${f.event.id}`;
        const listed = await http().get(`${base}/withdrawals`).set('Authorization', auth)
          .query({ status: 'APPROVED', page: 1, limit: 1 }).expect(200);
        expect(listed.body).toMatchObject({
          page: 1, limit: 1, total: 1, withdrawals: [{ id: withdrawal.id, generation: 1 }],
        });
        expect(listed.text).not.toContain(foreign.withdrawal.id);
        const listedRefunds = await http().get(`${base}/refunds`).set('Authorization', auth)
          .query({ status: 'REQUIRED', method: 'IN_PERSON', page: 1, limit: 1 }).expect(200);
        expect(listedRefunds.body).toMatchObject({
          page: 1, limit: 1, total: 1, refunds: [{ id: refund.id, canConfirmCash: true }],
        });
        for (const response of [listed, listedRefunds]) {
          expect(response.text).not.toContain(providerRef);
          expect(response.text).not.toContain(idempotencyKey);
          expect(response.text).not.toContain(foreign.refund.id);
        }
        for (const [collection, filter] of [
          ['refunds', { status: 'REQUIRED', method: 'IN_PERSON' }],
          ['withdrawals', { status: 'APPROVED' }],
        ] as const) {
          const response = await http().get(`${base}/${collection}`).set('Authorization', auth)
            .query({ ...filter, page: 2, limit: 1 }).expect(200);
          expect(response.body).toMatchObject({ page: 2, limit: 1, total: 1, [collection]: [] });
        }
        const before = await state(f.registration.id);
        const foreignBefore = await state(unrelated.registration.id);
        await http().post(`${base}/refunds/${foreign.refund.id}/confirm-cash`)
          .set('Authorization', auth).send({ confirmed: true }).expect(404);
        expect(await state(f.registration.id)).toEqual(before);
        expect(await state(unrelated.registration.id)).toEqual(foreignBefore);
      });

      it('D-04 confirms a real cash payment only through its authorized event route', async () => {
        const f = await registrationFixture();
        const foreign = await registrationFixture();
        const { student, registration, payment } = await createPendingCashAttendee(f.event.id);
        const outsider = await createStudent();
        const disabled = await createAdmin(f.club.id, 'SECOND_ADMIN');
        const adminAuth = await authorization(f.admin.account.id);
        const disabledAuth = await authorization(disabled.account.id);
        const outsiderAuth = await authorization(outsider.account.id);
        const foreignAuth = await authorization(foreign.admin.account.id);
        const route = `/events/${f.event.id}/payments/${payment.id}/confirm-cash`;
        const before = await state(registration.id);
        await http().post(route).set('Authorization', outsiderAuth).send({}).expect(403);
        await http().post(route).set('Authorization', foreignAuth).send({}).expect(403);
        await http().post(`/events/${foreign.event.id}/payments/${payment.id}/confirm-cash`)
          .set('Authorization', foreignAuth).send({}).expect(404);
        await http().post(route).set('Authorization', adminAuth)
          .send({ amount: '0.01', actorId: outsider.account.id, accountId: student.account.id }).expect(400);
        await prisma.account.update({ where: { id: disabled.account.id }, data: { status: 'DISABLED' } });
        await http().post(route).set('Authorization', disabledAuth).send({}).expect(401);
        await prisma.account.update({ where: { id: disabled.account.id }, data: { status: 'ACTIVE' } });
        await prisma.clubAdminAssignment.update({
          where: { id: disabled.assignment.id }, data: { revokedAt: new Date(), revokedById: f.admin.deanship.id },
        });
        await http().post(route).set('Authorization', disabledAuth).send({}).expect(403);
        const membershipRoute = await http().post(`/clubs/${f.club.id}/admin/payments/${payment.id}/confirm-cash`)
          .set('Authorization', adminAuth).send({});
        expect([400, 404, 409]).toContain(membershipRoute.status);
        expect(await state(registration.id)).toEqual(before);
        await http().post(route).set('Authorization', adminAuth).send({}).expect(201);
        expect(await state(registration.id)).toMatchObject({
          status: 'CONFIRMED', paymentStatus: 'PAID',
          payments: [{ id: payment.id, status: 'CONFIRMED', confirmedByAccountId: f.admin.account.id }],
        });
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
        expect(await prisma.membership.count({ where: { studentId: student.student.id } })).toBe(0);
      });

      it('D-05 completes HTTP initiation using the actual scheduled simulator and verified callback', async () => {
        const f = await registrationFixture({ capacity: 1 });
        const student = await createStudent();
        const registration = await registrationService().register(f.event.id, student.account.id);
        const auth = await authorization(student.account.id);
        const simulator = app.get(AutomaticPaymentSimulationService);
        const config = app.get(ConfigService);
        const flags = {
          NODE_ENV: 'development', ENABLE_PAYMENT_SIMULATION: 'true', ENABLE_AUTOMATIC_PAYMENT_SIMULATION: 'true',
        };
        const original = Object.keys(flags).map(key => [key, process.env[key]] as const);
        const route = `/event-registrations/${registration.id}/payments/online`;
        try {
          for (const [key, value] of Object.entries(flags)) config.set(key, value);
          for (const [key, value] of Object.entries({
            NODE_ENV: 'production', ENABLE_PAYMENT_SIMULATION: 'false', ENABLE_AUTOMATIC_PAYMENT_SIMULATION: 'false',
          })) {
            config.set(key, value);
            expect(simulator.isEnabled()).toBe(false);
            expect(simulator.schedule(randomUUID())).toBe(false);
            config.set(key, flags[key as keyof typeof flags]);
          }
          expect(simulator.isEnabled()).toBe(true);
          const initiated = await http().post(route).set('Authorization', auth).send({}).expect(201);
          const attemptId = initiated.body.attemptId as string;
          const paymentId = initiated.body.paymentId as string;
          expect(simulator.schedule(attemptId)).toBe(false);
          const duplicate = await http().post(route).set('Authorization', auth).send({}).expect(201);
          expect(duplicate.body).toMatchObject({ attemptId, existingAttempt: true });

          const until = Date.now() + 8000;
          let payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
          while (payment.status !== 'CONFIRMED' && Date.now() < until) {
            await new Promise<void>(resolve => setTimeout(resolve, 100));
            payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
          }
          expect(payment.status).toBe('CONFIRMED');
          expect(await state(registration.id)).toMatchObject({
            generation: 1, status: 'CONFIRMED', paymentStatus: 'PAID',
            payments: [{ id: paymentId, attempts: [{ id: attemptId, status: 'SUCCEEDED' }] }],
          });
          expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
          expect(await prisma.paymentProviderEvent.count({ where: { paymentAttemptId: attemptId, outcome: 'SUCCEEDED' } })).toBe(1);
          await simulator.complete(attemptId);
          expect(await prisma.paymentProviderEvent.count({ where: { paymentAttemptId: attemptId } })).toBe(1);
          expect(await prisma.membership.count({ where: { studentId: student.student.id } })).toBe(0);
        } finally {
          for (const [key, value] of original) {
            config.set(key, value);
            if (value === undefined) delete process.env[key];
          }
        }
      }, 15000);
    });


    it('T28 rejects withdrawal for free, unpaid, organizer and non-owner participants', async () => {
      const f = await registrationFixture({ memberFee: '0.00' });
      const member = await createStudent();
      await addActiveMembership(f.club.id, member.student.id);
      const free = await registrationService().register(f.event.id, member.account.id);
      const unpaid = await createPendingCashAttendee(f.event.id);
      const organizer = await prisma.eventRegistration.findFirstOrThrow({
        where: { eventId: f.event.id, accountId: f.admin.account.id, participationType: 'ORGANIZER' },
      });
      for (const [id, owner] of [
        [free.id, member.account.id], [unpaid.registration.id, unpaid.student.account.id],
        [organizer.id, f.admin.account.id],
      ]) {
        const before = await state(id);
        await expect(withdrawals.requestWithdrawal(id, owner)).rejects.toBeInstanceOf(ConflictException);
        expect(await state(id)).toEqual(before);
      }
      const captured = await paid();
      const before = await state(captured.registration.id);
      await expect(withdrawals.requestWithdrawal(captured.registration.id, member.account.id))
        .rejects.toBeInstanceOf(NotFoundException);
      expect(await state(captured.registration.id)).toEqual(before);
    });

    it('T28/T29 settles an organizer-conversion refund while preserving newer participation', async () => {
      const f = await paid();
      const withdrawal = await withdrawals.requestWithdrawal(f.registration.id, f.student.account.id);
      await addActiveMembership(f.club.id, f.student.student.id);
      const appointment = await prisma.boardAppointment.create({
        data: {
          clubId: f.club.id, studentId: f.student.student.id, position: 'Board Member',
          startDate: new Date(Date.now() - DAY_MS), endDate: new Date(Date.now() + 180 * DAY_MS),
        },
      });
      await adminService.assignAdmin(f.club.id, { boardAppointmentId: appointment.id, position: 'SECOND_ADMIN' }, f.admin.deanship.id);
      await convertAttendeeThroughCollaboration(
          f,
          f.student.student.id,
        );
      await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
      const organizer = await state(f.registration.id);
      expect(organizer).toMatchObject({
        status: 'CONFIRMED', generation: 2, participationType: 'ORGANIZER', paymentStatus: 'NOT_REQUIRED',
        refunds: [{ reason: 'ORGANIZER_CONVERSION', generation: 1, status: 'REQUIRED' }],
      });
      await expect(withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, 'APPROVE'))
        .rejects.toBeInstanceOf(ConflictException);
      await expect(refunds.confirmCashRefund(f.event.id, organizer.refunds[0].id, f.student.account.id))
        .rejects.toMatchObject({ response: expect.objectContaining({ code: 'SELF_CONFIRMATION_FORBIDDEN' }) });
      expect(await state(f.registration.id)).toEqual(organizer);
      await refunds.confirmCashRefund(f.event.id, organizer.refunds[0].id, f.admin.account.id);
      expect(await state(f.registration.id)).toEqual({
        ...organizer,
        payments: [expect.objectContaining({ id: f.payment.id, eventRegistrationGeneration: 1, status: 'REFUNDED' })],
        refunds: [expect.objectContaining({ id: organizer.refunds[0].id, generation: 1, status: 'COMPLETED' })],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('D-03 reconciles expired membership and event payments through global timeout reconciliation', async () => {
      const f = await registrationFixture();
      const { online, provider, callbacks } = eventOnlinePaymentServices();
      const member = await createStudent();
      const fee = await prisma.clubMembershipFeeVersion.findFirstOrThrow({ where: { clubId: f.club.id } });
      const [clock] = await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      const deadline = new Date(clock.now.getTime() + DAY_MS);
      const grace = new Date(deadline.getTime() + 30 * 60_000);
      const expired = new Date(clock.now.getTime() - 180_000);
      const application = await prisma.membershipApplication.create({
        data: {
          clubId: f.club.id, studentId: member.student.id, feeVersionId: fee.id,
          feeType: 'FIRST_TIME', quotedAmount: '30.00', status: 'PAYMENT_PROCESSING',
          registrationModeAtSubmission: 'ALWAYS_OPEN',
          paymentDeadlineAt: deadline, originalDeadlineAt: deadline, processingGraceEndsAt: grace,
        },
      });
      const membershipPayment = await prisma.payment.create({
        data: {
          membershipApplicationId: application.id, method: 'ONLINE', provider: 'SIMULATED',
          status: 'PROCESSING', amount: '30.00', currency: 'ILS',
        },
      });
      const membershipAttempt = await prisma.paymentAttempt.create({
        data: {
          paymentId: membershipPayment.id, status: 'PROCESSING', provider: 'SIMULATED',
          providerAttemptRef: `s9e-timeout-${randomUUID()}`, idempotencyKey: randomUUID(),
          initiatedAt: expired, nominalDeadlineAt: deadline, processingGraceEndsAt: grace,
        },
      });
      const student = await createStudent();
      const other = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const activeRegistration = await registrationService().register(f.event.id, other.account.id);
      const pending = await online.initiateOnlinePayment(student.account.id, registration.id);
      const active = await online.initiateOnlinePayment(other.account.id, activeRegistration.id);
      await prisma.paymentAttempt.update({ where: { id: pending.attemptId }, data: { initiatedAt: expired } });
      const activeBefore = await state(activeRegistration.id);
      const timeout = new SimulatedPaymentTimeoutService(prisma, new ConfigService(), provider, callbacks);
      await timeout.reconcileTimedOutAttempts();
      const rows = () => prisma.paymentAttempt.findMany({
        where: { id: { in: [pending.attemptId, membershipAttempt.id] } },
        orderBy: { id: 'asc' }, include: { payment: true, providerEvents: true },
      });
      const reconciled = await rows();
      expect(reconciled).toHaveLength(2);
      for (const attempt of reconciled) {
        expect(attempt).toMatchObject({
          status: 'FAILED', failureCode: 'SIMULATED_PAYMENT_TIMEOUT',
          payment: { status: 'FAILED' }, providerEvents: [{ outcome: 'FAILED', status: 'APPLIED' }],
        });
      }
      expect(reconciled.find(row => row.id === membershipAttempt.id)?.payment).toMatchObject({
        membershipApplicationId: application.id, eventRegistrationId: null,
      });
      expect(reconciled.find(row => row.id === pending.attemptId)?.payment).toMatchObject({
        membershipApplicationId: null, eventRegistrationId: registration.id,
      });
      expect(await prisma.membershipApplication.findUniqueOrThrow({ where: { id: application.id } }))
        .toMatchObject({ status: 'PENDING_PAYMENT', paidAt: null });
      expect(await state(registration.id)).toMatchObject({ status: 'PENDING_PAYMENT', paymentStatus: 'FAILED' });
      expect(await state(activeRegistration.id)).toEqual(activeBefore);
      expect(await prisma.paymentProviderEvent.count({ where: { paymentAttemptId: active.attemptId } })).toBe(0);
      expect(await prisma.membership.count({ where: { studentId: { in: [student.student.id, member.student.id] } } })).toBe(0);
      await timeout.reconcileTimedOutAttempts();
      expect(await rows()).toEqual(reconciled);
      expect(await state(activeRegistration.id)).toEqual(activeBefore);
    }, 30000);


    it('T27 blocks ordinary cancellation with an unresolved old-generation refund', async () => {
      const f = await registrationFixture();
      const attendee = await createPendingCashAttendee(f.event.id);
      const { registration, student, payment } = attendee;
      await prisma.payment.update({
        where: { id: payment.id }, data: { status: 'EXPIRED' },
      });
      const old = await prisma.payment.create({
        data: {
          eventRegistrationId: registration.id, eventRegistrationGeneration: registration.generation,
          status: 'REFUND_REQUIRED', method: 'IN_PERSON', provider: 'MANUAL',
          amount: '20.00', currency: 'ILS', confirmedAt: new Date(),
        },
      });
      await prisma.eventRefund.create({
        data: {
          paymentId: old.id, registrationId: registration.id, generation: registration.generation,
          reason: 'LATE_CAPTURE', status: 'REQUIRED', method: 'IN_PERSON',
          amount: '20.00', currency: 'ILS', idempotencyKey: randomUUID(),
        },
      });
      await prisma.eventRegistration.update({
        where: { id: registration.id }, data: { generation: registration.generation + 1 },
      });
      const before = await state(registration.id);
      await expect(withdrawals.cancelRegistration(registration.id, student.account.id))
        .rejects.toMatchObject({ response: expect.objectContaining({ code: 'PREVIOUS_REFUND_UNRESOLVED' }) });
      expect(await state(registration.id)).toEqual(before);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T33 blocks a new generation while a previous withdrawal is unresolved', async () => {
      const f = await paid();
      await withdrawals.requestWithdrawal(f.registration.id, f.student.account.id);
      await prisma.payment.update({ where: { id: f.payment.id }, data: { status: 'REFUNDED' } });
      await prisma.eventRegistration.update({
        where: { id: f.registration.id },
        data: { status: 'CANCELLED', paymentStatus: 'REFUNDED', cancelledAt: new Date(), endReason: 'VOLUNTARY_WITHDRAWAL' },
      });
      const before = await state(f.registration.id);
      await expect(registrationService().register(f.event.id, f.student.account.id))
        .rejects.toMatchObject({ response: expect.objectContaining({ code: 'PREVIOUS_WITHDRAWAL_UNRESOLVED' }) });
      expect(await state(f.registration.id)).toEqual(before);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T34 serializes ordinary cancellation against original cash payment confirmation', async () => {
      const f = await registrationFixture({ capacity: 1 });
      const { registration, student, payment } = await createPendingCashAttendee(f.event.id);
      const [cancelled, paid] = await Promise.allSettled([
        withdrawals.cancelRegistration(registration.id, student.account.id),
        eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, payment.id),
      ]);
      expect([cancelled, paid].filter(result => result.status === 'fulfilled')).toHaveLength(1);
      expect([cancelled, paid]).toContainEqual({ status: 'rejected', reason: expect.any(ConflictException) });
      const after = await state(registration.id);
      const cancellationWon = cancelled.status === 'fulfilled';
      expect(after).toMatchObject({
        generation: 1, status: cancellationWon ? 'CANCELLED' : 'CONFIRMED',
        paymentStatus: cancellationWon ? 'FAILED' : 'PAID', refunds: [],
        payments: [{ id: payment.id, status: cancellationWon ? 'EXPIRED' : 'CONFIRMED' }],
      });
      expect(after.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(cancellationWon ? 1 : 0);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(cancellationWon ? 0 : 1);
    });

    it('T29 denies collaborator, supervisor and revoked primary administrator refund mutations', async () => {
      const f = await paid();
      const { refund } = await approved(f);
      const collaborator = await createClub();
      const collaboratorAdmin = await createAdmin(collaborator.id);
      await prisma.eventClub.create({
        data: {
          eventId: f.event.id, clubId: collaborator.id, status: 'ACCEPTED',
          invitedByAccountId: f.admin.account.id, respondedByAccountId: collaboratorAdmin.account.id,
          respondedAt: new Date(), acceptedRevision: 1,
        },
      });
      const second = await createAdmin(f.club.id, 'SECOND_ADMIN');
      await prisma.clubAdminAssignment.update({ where: { id: second.assignment.id }, data: { revokedAt: new Date(), revokedById: f.admin.deanship.id } });
      await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
      const before = await state(f.registration.id);
      for (const account of [collaboratorAdmin.account, f.reviewer.account, second.account]) {
        await expect(refunds.confirmCashRefund(f.event.id, refund.id, account.id))
          .rejects.toBeInstanceOf(ForbiddenException);
        expect(await state(f.registration.id)).toEqual(before);
      }
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('T29 rejects non-ILS refund evidence at the database constraint', async () => {
      const f = await paid();
      const { refund } = await approved(f);
      const before = await state(f.registration.id);
      await expect(prisma.eventRefund.update({
        where: { id: refund.id }, data: { currency: 'USD' },
      })).rejects.toThrow('s9_refund_currency_ils');
      expect(await state(f.registration.id)).toEqual(before);
    });


    it('T28 decline retains captured funds and participation and rejects a later approval', async () => {
      const f = await paid();
      const withdrawal = await withdrawals.requestWithdrawal(f.registration.id, f.student.account.id);
      const before = await state(f.registration.id);
      const decide = (decision: 'APPROVE' | 'DECLINE') =>
        withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, decision);
      await decide('DECLINE');
      const declined = await state(f.registration.id);
      expect(declined).toMatchObject({
        status: 'CONFIRMED', generation: 1, paymentStatus: 'PAID', refunds: [],
        withdrawalRequests: [{ id: withdrawal.id, status: 'DECLINED', decidedById: f.admin.account.id }],
      });
      expect(declined.payments).toEqual(before.payments);
      expect(declined.history).toEqual(before.history);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await decide('DECLINE');
      await expect(decide('APPROVE')).rejects.toBeInstanceOf(ConflictException);
      expect(await state(f.registration.id)).toEqual(declined);
    });

    it('T34 cash refund settlement racing ordinary cancellation records only voluntary withdrawal', async () => {
      const f = await paid();
      const { refund, withdrawal } = await approved(f);
      const [cancel, settle] = await Promise.allSettled([
        withdrawals.cancelRegistration(f.registration.id, f.student.account.id),
        refunds.confirmCashRefund(f.event.id, refund.id, f.admin.account.id),
      ]);
      expect(cancel).toEqual({ status: 'rejected', reason: expect.any(ConflictException) });
      expect(settle).toMatchObject({ status: 'fulfilled', value: { alreadyCompleted: false } });
      const after = await state(f.registration.id);
      expect(after).toMatchObject({
        generation: 1, status: 'CANCELLED', paymentStatus: 'REFUNDED',
        payments: [{ id: f.payment.id, status: 'REFUNDED' }],
        refunds: [{ id: refund.id, status: 'COMPLETED' }],
        withdrawalRequests: [{ id: withdrawal.id, status: 'COMPLETED' }],
      });
      expect(after.history.filter(row => row.kind === 'CANCELLED')).toEqual([
        expect.objectContaining({ generation: 1, reason: 'VOLUNTARY_WITHDRAWAL', actorId: f.admin.account.id }),
      ]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

  });


  describe('Sprint 9E-C - online refund settlement', () => {
    const secret = 'sprint-9e-c-integration-simulator-signing-secret';
    const callbackRoute = '/payments/provider-events/simulated-refunds';
    const flags = {
      NODE_ENV: 'test',
      ENABLE_PAYMENT_SIMULATION: 'true',
      SIMULATED_PAYMENT_WEBHOOK_SECRET: secret,
    };
    let app: INestApplication;
    let config: ConfigService;
    let provider: SimulatedPaymentProvider;
    let withdrawals: EventWithdrawalsService;
    let onlineRefunds: EventOnlineRefundsService;
    const http = () => request(app.getHttpServer());
    const clock = async () => (await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0].now;

    async function authorization(accountId: string, role = 'STUDENT') {
      const token = await new JwtService().signAsync({ sub: accountId, role, purpose: 'access' }, {
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: '5m',
      });
      return `Bearer ${token}`;
    }

    beforeAll(async () => {
      const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = trackTestDatabaseResource(module.createNestApplication({ logger: false }), application => application.close());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      const previous = Object.entries(flags).map(([key]) => [key, process.env[key]] as const);
      config = app.get(ConfigService);
      try {
        for (const [key, value] of Object.entries(flags)) config.set(key, value);
        await app.init();
      } finally {
        for (const [key, value] of previous) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
      provider = app.get(SimulatedPaymentProvider);
      withdrawals = app.get(EventWithdrawalsService);
      onlineRefunds = app.get(EventOnlineRefundsService);
    });

    afterAll(async () => {
      await closeTestDatabaseResource(app);
    });

    async function captured() {
      const f = await registrationFixture({ capacity: 1 });
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const { online, provider, callbacks } = eventOnlinePaymentServices();
      const payment = await online.initiateOnlinePayment(student.account.id, registration.id);
      const signed = await createEventProviderCallback(provider, payment.attemptId, 'SUCCEEDED');
      const capture = await callbacks.processSignedEvent(signed);
      expect(capture).toMatchObject({ eventStatus: 'APPLIED', paymentStatus: 'CONFIRMED' });
      return { ...f, student, registration, payment, captureEvent: JSON.parse(signed.payload) };
    }

    type Captured = Awaited<ReturnType<typeof captured>>;

    function participation(f: Captured) {
      return prisma.eventRegistration.findUniqueOrThrow({
        where: { id: f.registration.id },
        include: {
          payments: { orderBy: { id: 'asc' }, include: { attempts: { orderBy: { id: 'asc' } } } },
          history: { orderBy: { id: 'asc' } },
          invitations: { orderBy: { id: 'asc' } },
          refunds: { orderBy: { id: 'asc' } },
          withdrawalRequests: { orderBy: { id: 'asc' } },
        },
      });
    }

    const ledger = (f: Captured, outcome: string) => prisma.paymentProviderEvent.findMany({
      where: { paymentAttemptId: f.payment.attemptId, outcome },
      orderBy: [{ providerOccurredAt: 'asc' }, { id: 'asc' }],
    });

    const approve = (f: Captured, id: string) =>
      withdrawals.decideWithdrawal(f.event.id, id, f.admin.account.id, 'APPROVE');

    async function requested(f: Captured) {
      return withdrawals.requestWithdrawal(f.registration.id, f.student.account.id, 'Cannot attend');
    }

    async function getRefund(f: Captured) {
      return prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: f.payment.paymentId } });
    }

    async function processing(f: Captured) {
      const withdrawal = await requested(f);
      await approve(f, withdrawal.id);
      const refund = await getRefund(f);
      expect(refund).toMatchObject({ status: 'PROCESSING', providerRefundRef: expect.any(String) });
      return { withdrawal, refund };
    }

    type Refund = Awaited<ReturnType<typeof getRefund>>;

    async function signed(refund: Refund, outcome: 'SUCCEEDED' | 'FAILED' | 'UNKNOWN', occurredAt?: Date) {
      if (!refund.providerRefundRef || !refund.currentOperationId) throw new Error('Expected persisted refund initiation evidence');
      return provider.createSignedRefundEvent({
        providerRefundRef: refund.providerRefundRef, operationId: refund.currentOperationId,
        amount: refund.amount.toFixed(2),
        currency: refund.currency, outcome, occurredAt: occurredAt ?? await clock(),
      });
    }

    const callback = (event: { payload: string; signature: string }) => http().post(callbackRoute).send(event);

    const sign = (payload: string) => ({
      payload, signature: createHmac('sha256', secret).update(payload, 'utf8').digest('hex'),
    });

    const retry = (f: Captured, refund: Refund) => onlineRefunds.initiateOrRetryRefund(f.event.id, refund.id, f.admin.account.id);
    const retryPath = (eventId: string, refundId: string) => `/events/${eventId}/refunds/${refundId}/retry-online`;
    const simulationPath = (refundId: string) => `/payments/simulation/refunds/${refundId}/outcome`;

    it('T30 approves and automatically initiates one refund, then atomically settles a signed success', async () => {
      const f = await captured();
      const membership = await addActiveMembership(f.club.id, f.student.student.id);
      const withdrawal = await requested(f);
      const invitation = await prisma.eventInvitation.findFirstOrThrow({ where: {
        eventId: f.event.id, registrationId: f.registration.id, generation: 1, kind: 'QR', revokedAt: null,
      } });
      const before = await participation(f);
      expect(before).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID', refunds: [],
        withdrawalRequests: [{ id: withdrawal.id, status: 'REQUESTED' }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);

      await Promise.all([approve(f, withdrawal.id), approve(f, withdrawal.id)]);
      const refund = await getRefund(f);
      await Promise.all([retry(f, refund), approve(f, withdrawal.id)]);
      const retainingSeat = await participation(f);
      expect(retainingSeat).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID', generation: 1,
        withdrawalRequests: [{ id: withdrawal.id, status: 'APPROVED', decidedById: f.admin.account.id }],
        refunds: [{ id: refund.id, generation: 1, status: 'PROCESSING', reason: 'VOLUNTARY',
          withdrawalRequestId: withdrawal.id, paymentId: f.payment.paymentId,
          amount: before.payments[0].amount, currency: before.payments[0].currency,
          providerRefundRef: expect.any(String), completedAt: null }],
      });
      expect(retainingSeat.payments).toEqual(before.payments);
      expect(retainingSeat.history).toEqual(before.history);
      expect(retainingSeat.invitations).toEqual([invitation]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      expect(await ledger(f, 'REFUND_INITIATED')).toEqual([expect.objectContaining({
        paymentAttemptId: f.payment.attemptId, status: 'APPLIED', providerEventId: expect.stringMatching(/^internal-refund-initiation:/),
      })]);

      const success = await signed(refund, 'SUCCEEDED');
      const another = await signed(refund, 'SUCCEEDED');
      await Promise.all([callback(success).expect(200), callback(success).expect(200), callback(another).expect(200)]);
      const settled = await participation(f);
      const completedAt = settled.refunds[0].completedAt;
      expect(completedAt).toBeInstanceOf(Date);
      expect(settled).toMatchObject({
        generation: 1, status: 'CANCELLED', paymentStatus: 'REFUNDED', endReason: 'VOLUNTARY_WITHDRAWAL',
        cancelledAt: completedAt,
        refunds: [{ id: refund.id, status: 'COMPLETED', completedAt, completedById: null,
          providerRefundRef: refund.providerRefundRef, idempotencyKey: refund.idempotencyKey }],
        withdrawalRequests: [{ id: withdrawal.id, status: 'COMPLETED', completedAt }],
        payments: [{ id: f.payment.paymentId, status: 'REFUNDED',
          confirmedAt: before.payments[0].confirmedAt, confirmedByAccountId: before.payments[0].confirmedByAccountId,
          providerPaymentId: before.payments[0].providerPaymentId,
          attempts: [{ id: f.payment.attemptId, status: 'REFUNDED', refundReference: refund.providerRefundRef }] }],
        invitations: [{ id: invitation.id, revokedAt: completedAt }],
      });
      expect(settled.history).toEqual(expect.arrayContaining(before.history));
      expect(settled.history.filter(row => row.kind === 'CANCELLED')).toEqual([
        expect.objectContaining({ generation: 1, actorId: null, reason: 'VOLUNTARY_WITHDRAWAL' }),
      ]);
      const evidence = await ledger(f, 'REFUND_SUCCEEDED');
      expect(evidence.map(event => event.status).sort()).toEqual(['APPLIED', 'IGNORED']);
      expect(await ledger(f, 'SUCCEEDED')).toHaveLength(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      expect(await prisma.membership.findUniqueOrThrow({ where: { id: membership.id } })).toEqual(membership);
      expect(await prisma.membership.count({ where: { studentId: f.student.student.id } })).toBe(1);
    });

    it('T30 failure and unknown retain the seat, and a retry preserves reference and ignores old outcomes', async () => {
      const f = await captured();
      const { refund, withdrawal } = await processing(f);
      const before = await participation(f);
      const unknown = await signed(refund, 'UNKNOWN');
      for (const event of [unknown, unknown, await signed(refund, 'UNKNOWN')]) await callback(event).expect(200);
      expect(await participation(f)).toEqual({
        ...before,
        refunds: [{ ...before.refunds[0], updatedAt: expect.any(Date), lastErrorSafe: expect.any(String) }],
      });
      await retry(f, refund);
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(1);

      const failure = await signed(refund, 'FAILED');
      await callback(failure).expect(200);
      await callback(failure).expect(200);
      const failed = await participation(f);
      expect(failed).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID',
        refunds: [{ status: 'FAILED', completedAt: null, completedById: null }],
        withdrawalRequests: [{ id: withdrawal.id, status: 'APPROVED', completedAt: null }],
      });
      expect(failed.payments).toEqual(before.payments);
      expect(failed.history).toEqual(before.history);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      const first = (await ledger(f, 'REFUND_INITIATED'))[0];
      const oldFailure = await signed(refund, 'FAILED', first.providerOccurredAt);
      const oldUnknown = await signed(refund, 'UNKNOWN', first.providerOccurredAt);
      const oldSuccess = await signed(refund, 'SUCCEEDED', first.providerOccurredAt);
      const auth = await authorization(f.admin.account.id);
      await Promise.all([
        http().post(retryPath(f.event.id, refund.id)).set('Authorization', auth).send({}).expect(201),
        retry(f, refund),
      ]);
      const current = await getRefund(f);
      expect(current).toMatchObject({
        id: refund.id, idempotencyKey: refund.idempotencyKey, providerRefundRef: refund.providerRefundRef, status: 'PROCESSING',
        currentOperationId: expect.any(String),
      });
      expect(current.currentOperationId).not.toBe(refund.currentOperationId);
      expect((await ledger(f, 'REFUND_INITIATED')).map(row => row.providerEventId)).toEqual([
        refund.currentOperationId, current.currentOperationId,
      ]);
      for (const event of [oldFailure, oldUnknown]) {
        expect((await callback(event).expect(200)).body.eventStatus).toBe('IGNORED');
        expect((await getRefund(f)).status).toBe('PROCESSING');
      }
      await callback(oldSuccess).expect(200);
      const completed = await participation(f);
      expect(completed).toMatchObject({ paymentStatus: 'REFUNDED', status: 'CANCELLED', refunds: [{ status: 'COMPLETED' }] });
      await callback(await signed(refund, 'FAILED')).expect(200);
      await callback(await signed(refund, 'UNKNOWN')).expect(200);
      expect(await participation(f)).toEqual(completed);
    });

    it('T30 callback validates chronology, amount and shared ledger identity against an initiated refund', async () => {
      // Independent events keep the foreign operation genuinely unrelated.
      const [f, otherEvent] = await Promise.all([captured(), captured()]);
      const [{ refund }, unrelated] = await Promise.all([processing(f), processing(otherEvent)]);
      const before = await participation(f);
      const valid = await signed(refund, 'UNKNOWN');
      const payload = JSON.parse(valid.payload);
      const check = async (changes: Record<string, unknown>, status: number) => {
        await callback(sign(JSON.stringify({ ...payload, ...changes }))).expect(status);
      };
      await check({ amount: '0.01' }, 409);
      await check({ occurredAt: new Date((await clock()).getTime() + DAY_MS).toISOString() }, 400);
      await check({ occurredAt: new Date(refund.requestedAt.getTime() - 1000).toISOString() }, 400);
      const initiation = (await ledger(f, 'REFUND_INITIATED'))[0];
      await check({ occurredAt: new Date(initiation.providerOccurredAt.getTime() - 1).toISOString() }, 400);
      await check({ providerEventId: f.captureEvent.providerEventId }, 409);
      await check({ operationId: undefined }, 400);
      await check({ operationId: `internal-refund-initiation:${randomUUID()}` }, 409);
      await check({ operationId: unrelated.refund.currentOperationId }, 409);
      expect(await participation(f)).toEqual(before);
      expect(await ledger(f, 'REFUND_UNKNOWN')).toHaveLength(0);
      await callback(valid).expect(200);
      await callback(valid).expect(200);
      await check({ outcome: 'SUCCEEDED' }, 409);
      expect(await ledger(f, 'REFUND_UNKNOWN')).toHaveLength(1);
      expect(await participation(f)).toEqual({
        ...before,
        refunds: [{ ...before.refunds[0], updatedAt: expect.any(Date), lastErrorSafe: expect.any(String) }],
      });
    });

    it.each(['registration deadline', 'event start'])('T32 settles initiated refunds after %s', async boundary => {
      const f = await captured();
      const { refund } = await processing(f);
      const elapsed = new Date((await clock()).getTime() - 1000);
      await moveEventPaymentDeadline(f.event.id, elapsed);
      if (boundary === 'event start') {
        await prisma.event.update({ where: { id: f.event.id }, data: { startsAt: elapsed } });
      }
      const outstanding = await getRefund(f);
      expect(outstanding).toMatchObject({ status: 'PROCESSING', completedAt: null });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await callback(await signed(refund, 'SUCCEEDED')).expect(200);
      const after = await participation(f);
      expect(after).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', refunds: [{ status: 'COMPLETED' }] });
      await retry(f, refund);
      expect(await participation(f)).toEqual(after);
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it.each(['before cutoff', 'at cutoff', 'after deadline', 'after event start'] as const)(
      'T32 recovers a timely approval after failed initiation %s', async timing => {
      const f = await captured();
      const withdrawal = await requested(f);
      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: f.payment.paymentId } });
      await prisma.payment.update({ where: { id: payment.id }, data: { providerPaymentId: `invalid-${randomUUID()}` } });
      await approve(f, withdrawal.id);
      const obligation = await getRefund(f);
      expect(obligation).toMatchObject({ status: 'REQUIRED', providerRefundRef: null, completedAt: null });
      expect(await participation(f)).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID', withdrawalRequests: [{ status: 'APPROVED' }],
      });
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(0);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await prisma.payment.update({ where: { id: payment.id }, data: { providerPaymentId: payment.providerPaymentId } });
      const elapsed = new Date((await clock()).getTime() - 1000);
      if (timing === 'after deadline' || timing === 'after event start') {
        await moveEventPaymentDeadline(f.event.id, elapsed);
      }
      if (timing === 'after event start') {
        await prisma.event.update({ where: { id: f.event.id }, data: { startsAt: elapsed } });
      }
      const beforeRetry = await participation(f);
      const unrelated = await createStudent();
      await expect(onlineRefunds.initiateOrRetryRefund(f.event.id, obligation.id, unrelated.account.id))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(await participation(f)).toEqual(beforeRetry);
      const exactCutoff = await clock();
      if (timing === 'at cutoff') {
        await prisma.eventWithdrawalRequest.update({ where: { id: withdrawal.id }, data: { deadlineAt: exactCutoff } });
      }
      const time = timing === 'at cutoff'
        ? jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(exactCutoff)
        : undefined;
      try {
        await retry(f, obligation);
      } finally {
        time?.mockRestore();
      }
      const active = await getRefund(f);
      expect(active).toMatchObject({ id: obligation.id, status: 'PROCESSING', currentOperationId: expect.any(String) });
      expect(await ledger(f, 'REFUND_INITIATED')).toEqual([expect.objectContaining({ providerEventId: active.currentOperationId })]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      const outcome = await signed(active, 'SUCCEEDED');
      await callback(outcome).expect(200);
      await callback(outcome).expect(200);
      expect(await participation(f)).toMatchObject({
        generation: 1, status: 'CANCELLED', paymentStatus: 'REFUNDED',
        refunds: [{ id: obligation.id, status: 'COMPLETED' }],
      });
      expect(await ledger(f, 'REFUND_SUCCEEDED')).toEqual([expect.objectContaining({ status: 'APPLIED' })]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T32 permits retry after cutoff for an earlier initiated and definitively failed refund', async () => {
      const f = await captured();
      const { refund } = await processing(f);
      await callback(await signed(refund, 'FAILED')).expect(200);
      await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1000));
      await retry(f, refund);
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(2);
      expect(await getRefund(f)).toMatchObject({ status: 'PROCESSING', providerRefundRef: refund.providerRefundRef });
      const current = await getRefund(f);
      await callback(await signed(current, 'SUCCEEDED')).expect(200);
      expect(await participation(f)).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', refunds: [{ status: 'COMPLETED' }] });
    });

    async function appoint(f: Captured, administrator = false) {
      await addActiveMembership(f.club.id, f.student.student.id);
      const appointment = await prisma.boardAppointment.create({ data: {
        clubId: f.club.id, studentId: f.student.student.id, position: 'Board Member',
        startDate: new Date(Date.now() - DAY_MS), endDate: new Date(Date.now() + 90 * DAY_MS),
      } });
      if (administrator) {
        await adminService.assignAdmin(f.club.id, { boardAppointmentId: appointment.id, position: 'SECOND_ADMIN' }, f.admin.deanship.id);
      }
    }

    it.each(['REQUESTED', 'PROCESSING', 'FAILED'] as const)(
      'T30 organizer conversion and settlement preserve the organizer generation after %s',
      async stage => {
        const f = await captured();
        const withdrawal = await requested(f);
        let prior: Refund | undefined;
        if (stage !== 'REQUESTED') {
          await approve(f, withdrawal.id);
          prior = await getRefund(f);
          if (stage === 'FAILED') {
            await callback(await signed(prior, 'FAILED')).expect(200);
            prior = await getRefund(f);
          }
        }
        await convertAttendeeThroughCollaboration(
          f,
          f.student.student.id,
        );
        await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
        const converted = await participation(f);
        const refund = await getRefund(f);
        expect(converted).toMatchObject({
          generation: 2, status: 'CONFIRMED', participationType: 'ORGANIZER', paymentStatus: 'NOT_REQUIRED',
          withdrawalRequests: [{ id: withdrawal.id, status: 'SUPERSEDED' }],
          refunds: [{ id: refund.id, generation: 1, paymentId: f.payment.paymentId, reason: 'ORGANIZER_CONVERSION',
            status: stage === 'REQUESTED' ? 'REQUIRED' : stage }],
        });
        if (prior) expect(refund).toMatchObject({
          id: prior.id, idempotencyKey: prior.idempotencyKey, amount: prior.amount, currency: prior.currency,
          providerRefundRef: prior.providerRefundRef,
        });
        const replacement = await createStudent();
        const occupying = await registrationService().register(f.event.id, replacement.account.id);
        const { online, provider, callbacks } = eventOnlinePaymentServices();
        const payment = await online.initiateOnlinePayment(replacement.account.id, occupying.id);
        await callbacks.processSignedEvent(await createEventProviderCallback(provider, payment.attemptId, 'SUCCEEDED'));
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
        await retry(f, refund);
        const current = await getRefund(f);
        await callback(await signed(current, 'SUCCEEDED')).expect(200);
        expect(await participation(f)).toEqual({
          ...converted,
          payments: [expect.objectContaining({ id: f.payment.paymentId, status: 'REFUNDED' })],
          refunds: [expect.objectContaining({ id: refund.id, generation: 1, status: 'COMPLETED' })],
        });
        await retry(f, current);
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
        expect((await getRefund(f)).status).toBe('COMPLETED');
      },
    );

    it.each(['LATE_CAPTURE', 'CAPACITY'] as const)('T30 settles a %s obligation from a verified late capture', async reason => {
      const isCapacity = reason === 'CAPACITY';
      const f = await registrationFixture({ capacity: 1, memberFee: '0.00' });
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const { online, provider, callbacks } = eventOnlinePaymentServices();
      const payment = await online.initiateOnlinePayment(student.account.id, registration.id);
      if (isCapacity) {
        const free = await createStudent();
        await addActiveMembership(f.club.id, free.student.id);
        await registrationService().register(f.event.id, free.account.id);
      } else {
        const deadline = new Date((await clock()).getTime() - 31 * 60_000);
        await moveEventPaymentDeadline(f.event.id, deadline);
        await prisma.paymentAttempt.update({ where: { id: payment.attemptId }, data: {
          initiatedAt: new Date(deadline.getTime() - 60_000), nominalDeadlineAt: deadline,
          processingGraceEndsAt: new Date(deadline.getTime() + 30 * 60_000),
        } });
        expect(await eventPaymentExpirationService().expireRegistration(registration.id)).toBe(true);
      }
      await callbacks.processSignedEvent(await createEventProviderCallback(provider, payment.attemptId, 'SUCCEEDED'));
      const obligation = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: payment.paymentId } });
      const original = await prisma.payment.findUniqueOrThrow({ where: { id: payment.paymentId } });
      expect(obligation).toMatchObject({ reason, status: 'REQUIRED', generation: 1, registrationId: registration.id });
      expect(original).toMatchObject({ confirmedAt: null, status: 'REFUND_REQUIRED' });
      const attempts = () => prisma.paymentAttempt.findUniqueOrThrow({ where: { id: payment.attemptId } });
      expect(await attempts()).toMatchObject({ status: 'LATE_SUCCESS_REFUND_REQUIRED' });
      await onlineRefunds.initiateOrRetryRefund(f.event.id, obligation.id, f.admin.account.id);
      const initiated = await prisma.eventRefund.findUniqueOrThrow({ where: { id: obligation.id } });
      await callback(await signed(initiated, 'SUCCEEDED')).expect(200);
      expect(await attempts()).toMatchObject({ status: 'REFUNDED', refundReference: initiated.providerRefundRef });
      expect(await prisma.payment.findUniqueOrThrow({ where: { id: original.id } })).toMatchObject({
        status: 'REFUNDED', confirmedAt: null,
      });
      expect(await prisma.eventRegistration.findUniqueOrThrow({ where: { id: registration.id } })).toMatchObject({
        generation: 1, status: isCapacity ? 'CANCELLED' : 'EXPIRED', paymentStatus: 'REFUNDED',
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(isCapacity ? 1 : 0);
    });

    it('T30 HTTP retry is idempotent after verified completion', async () => {
      const f = await captured();
      const { refund } = await processing(f);
      const admin = await authorization(f.admin.account.id);
      await callback(await signed(refund, 'SUCCEEDED')).expect(200);
      const completed = await participation(f);
      await http().post(retryPath(f.event.id, refund.id)).set('Authorization', admin).send({}).expect(201);
      expect(await participation(f)).toEqual(completed);
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(1);
    });

    it('T30 Deanship simulation applies all three outcomes through signed callbacks', async () => {
      const f = await captured();
      const { refund } = await processing(f);
      const staff = await authorization(f.admin.deanship.id, 'DEANSHIP');
      const path = simulationPath(refund.id);
      await http().post(path).set('Authorization', staff).send({ outcome: 'UNKNOWN' }).expect(201);
      expect(await ledger(f, 'REFUND_UNKNOWN')).toEqual([expect.objectContaining({ status: 'APPLIED' })]);
      await http().post(path).set('Authorization', staff).send({ outcome: 'FAILED' }).expect(201);
      expect(await ledger(f, 'REFUND_FAILED')).toEqual([expect.objectContaining({ status: 'APPLIED' })]);
      await http().post(path).set('Authorization', staff).send({ outcome: 'SUCCEEDED' }).expect(409);
      await retry(f, refund);
      await http().post(path).set('Authorization', staff).send({ outcome: 'SUCCEEDED' }).expect(201);
      expect(await ledger(f, 'REFUND_SUCCEEDED')).toEqual([expect.objectContaining({ status: 'APPLIED' })]);
      expect(await participation(f)).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
      await http().post(path).set('Authorization', staff).send({ outcome: 'SUCCEEDED' }).expect(409);
    });

    it('T30 racing a failure, retry and duplicate success cannot reopen repayment', async () => {
      const f = await captured();
      const { refund } = await processing(f);
      const failure = await signed(refund, 'FAILED');
      const success = await signed(refund, 'SUCCEEDED');
      await Promise.all([
        callback(failure).expect(200), callback(success).expect(200),
        callback(success).expect(200), retry(f, refund),
      ]);
      expect(await participation(f)).toMatchObject({
        status: 'CANCELLED', generation: 1, paymentStatus: 'REFUNDED',
        refunds: [{ id: refund.id, status: 'COMPLETED' }],
        payments: [{ status: 'REFUNDED', attempts: [{ status: 'REFUNDED' }] }],
      });
      expect(await ledger(f, 'REFUND_SUCCEEDED')).toEqual([expect.objectContaining({ status: 'APPLIED' })]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T30 replays the same verified repayment once a reconciliation blocker is corrected', async () => {
      const f = await captured();
      const { refund, withdrawal } = await processing(f);
      await prisma.eventWithdrawalRequest.update({ where: { id: withdrawal.id }, data: { status: 'SUPERSEDED' } });
      const success = await signed(refund, 'SUCCEEDED');
      const blocked = await callback(success).expect(200);
      expect(blocked.body).toMatchObject({ eventStatus: 'RECONCILIATION_REQUIRED', refundStatus: 'PROCESSING' });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      const [original] = await ledger(f, 'REFUND_SUCCEEDED');
      expect(original.status).toBe('RECONCILIATION_REQUIRED');
      const pending = await callback(success).expect(200);
      expect(pending.body.eventStatus).toBe('RECONCILIATION_REQUIRED');
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      const altered = sign(JSON.stringify({ ...JSON.parse(success.payload), failureCode: 'ALTERED' }));
      await callback(altered).expect(409);
      await prisma.eventWithdrawalRequest.update({ where: { id: withdrawal.id }, data: { status: 'APPROVED' } });
      await Promise.all([callback(success).expect(200), callback(success).expect(200)]);
      expect(await participation(f)).toMatchObject({
        status: 'CANCELLED', paymentStatus: 'REFUNDED', refunds: [{ id: refund.id, status: 'COMPLETED' }],
      });
      expect(await ledger(f, 'REFUND_SUCCEEDED')).toEqual([expect.objectContaining({
        id: original.id, receivedAt: original.receivedAt, status: 'APPLIED',
      })]);
      const settled = await participation(f);
      expect(settled.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
      await callback(success).expect(200);
      expect(await participation(f)).toEqual(settled);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T30 an old failure or unknown with the retry timestamp cannot affect the new operation', async () => {
      const f = await captured();
      const { refund } = await processing(f);
      const failure = await signed(refund, 'FAILED');
      await callback(failure).expect(200);
      await retry(f, refund);
      const initiations = await ledger(f, 'REFUND_INITIATED');
      expect(initiations).toHaveLength(2);
      const occurredAt = initiations[1].providerOccurredAt;
      // Model the provider and application recording events in the same millisecond.
      // The old delivery still uses the same logical reference across both operations.
      const current = await getRefund(f);
      expect(current.currentOperationId).not.toBe(refund.currentOperationId);
      for (const outcome of ['FAILED', 'UNKNOWN'] as const) {
        const oldDelivery = await signed(refund, outcome, occurredAt);
        const result = await callback(oldDelivery).expect(200);
        expect(result.body).toMatchObject({ eventStatus: 'IGNORED', refundStatus: 'PROCESSING' });
      }
      expect(await getRefund(f)).toMatchObject({ status: 'PROCESSING', completedAt: null });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('T30 organizer conversion racing success retains organizer participation and one settlement', async () => {
      const f = await captured();
      const { refund } = await processing(f);
      const success = await signed(refund, 'SUCCEEDED');

      await Promise.all([
        convertAttendeeThroughCollaboration(
          f,
          f.student.student.id,
        ),
        callback(success).expect(200),
      ]);
      const after = await participation(f);
      expect(after).toMatchObject({
        status: 'CONFIRMED', participationType: 'ORGANIZER', paymentStatus: 'NOT_REQUIRED', generation: 2,
        refunds: [{ id: refund.id, status: 'COMPLETED', generation: 1 }],
        payments: [{ id: f.payment.paymentId, status: 'REFUNDED' }],
      });
      expect(await ledger(f, 'REFUND_SUCCEEDED')).toEqual([expect.objectContaining({ status: 'APPLIED' })]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T30 rejects cash obligations on both online refund entry points and keeps reclassified cash settlement valid', async () => {
      const f = await registrationFixture();
      const attendee = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id);
      const request = await withdrawals.requestWithdrawal(attendee.registration.id, attendee.student.account.id);
      await withdrawals.decideWithdrawal(f.event.id, request.id, f.admin.account.id, 'APPROVE');
      const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.id } });
      const auth = await authorization(f.admin.account.id);
      await http().post(retryPath(f.event.id, refund.id)).set('Authorization', auth).send({}).expect(409);
      await http().post(simulationPath(refund.id)).set('Authorization', await authorization(f.admin.deanship.id, 'DEANSHIP'))
        .send({ outcome: 'SUCCEEDED' }).expect(409);
      expect(await prisma.eventRefund.findUniqueOrThrow({ where: { id: refund.id } })).toEqual(refund);
      await convertAttendeeThroughCollaboration(
  f,
  attendee.student.student.id,
);
      await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
      const registration = () => prisma.eventRegistration.findUniqueOrThrow({ where: { id: attendee.registration.id } });
      const organizer = await registration();
      expect(organizer).toMatchObject({ generation: 2, status: 'CONFIRMED', participationType: 'ORGANIZER' });
      await http().post(`/events/${f.event.id}/refunds/${refund.id}/confirm-cash`).set('Authorization', auth)
        .send({ confirmed: true }).expect(201);
      expect(await registration()).toEqual(organizer);
      expect(await prisma.eventRefund.findUniqueOrThrow({ where: { id: refund.id } })).toMatchObject({
        reason: 'ORGANIZER_CONVERSION', status: 'COMPLETED', completedById: f.admin.account.id,
        idempotencyKey: refund.idempotencyKey, generation: 1,
      });
    });

    it('T30 callback rejects invalid envelopes and cross-protocol submissions before any refund lookup', async () => {
      const f = await captured();
      const before = await participation(f);
      const valid = provider.createSignedRefundEvent({
        providerRefundRef: `unrecognized-${randomUUID()}`, operationId: `internal-refund-initiation:${randomUUID()}`, amount: '20.00',
        currency: 'ILS', outcome: 'SUCCEEDED', occurredAt: await clock(),
      });
      const payload = JSON.parse(valid.payload);
      expect(provider.verifyRefundEvent(valid)).toMatchObject({
        providerRefundRef: payload.providerRefundRef, outcome: 'SUCCEEDED', amount: '20.00', currency: 'ILS',
      });
      await callback(valid).expect(404);
      await callback({ ...valid, signature: '0'.repeat(64) }).expect(401);
      await callback({ ...valid, payload: JSON.stringify({ ...payload, amount: '0.01' }) }).expect(401);
      await callback(sign('{')).expect(400);
      for (const changes of [
        { eventType: 'PAYMENT' }, { eventType: undefined }, { outcome: 'PENDING' },
        { currency: 'USD' }, { occurredAt: 'not-a-timestamp' },
        { providerEventId: 'internal-refund-initiation:reserved' },
      ]) {
        await callback(sign(JSON.stringify({ ...payload, ...changes }))).expect(400);
      }
      await callback(sign(JSON.stringify(f.captureEvent))).expect(400);
      await http().post('/payments/provider-events/simulated').send(valid).expect(400);
      expect(await participation(f)).toEqual(before);
      expect(await ledger(f, 'SUCCEEDED')).toHaveLength(1);
    });

    it('T30 retry and simulation reject unauthorized HTTP requests without relying on refund initiation', async () => {
      const f = await captured();
      const withdrawal = await requested(f);
      const previous = process.env.ENABLE_PAYMENT_SIMULATION;
      try {
        config.set('ENABLE_PAYMENT_SIMULATION', 'false');
        await approve(f, withdrawal.id);
      } finally {
        config.set('ENABLE_PAYMENT_SIMULATION', 'true');
        if (previous === undefined) delete process.env.ENABLE_PAYMENT_SIMULATION;
        else process.env.ENABLE_PAYMENT_SIMULATION = previous;
      }
      const refund = await getRefund(f);
      expect(refund.status).toBe('REQUIRED');
      const unrelated = await registrationFixture();
      const collaborator = await createClub();
      const collaboratorAdmin = await createAdmin(collaborator.id);
      await prisma.eventClub.create({ data: {
        eventId: f.event.id, clubId: collaborator.id, status: 'ACCEPTED', invitedByAccountId: f.admin.account.id,
        respondedByAccountId: collaboratorAdmin.account.id, respondedAt: await clock(), acceptedRevision: 1,
      } });
      const revoked = await createAdmin(f.club.id, 'SECOND_ADMIN');
      const revokedToken = await authorization(revoked.account.id);
      await prisma.account.update({ where: { id: revoked.account.id }, data: { status: 'DISABLED' } });
      const path = retryPath(f.event.id, refund.id);
      const simulation = simulationPath(refund.id);
      await http().post(path).set('Authorization', revokedToken).send({}).expect(401);
      await prisma.account.update({ where: { id: revoked.account.id }, data: { status: 'ACTIVE' } });
      await prisma.clubAdminAssignment.update({ where: { id: revoked.assignment.id }, data: {
        revokedAt: await clock(), revokedById: f.admin.deanship.id,
      } });
      await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
      const snapshot = await participation(f);
      const staff = await authorization(f.admin.deanship.id, 'DEANSHIP');
      const primary = await authorization(f.admin.account.id);
      const otherPrimary = await authorization(unrelated.admin.account.id);
      const supervisor = await authorization(f.reviewer.account.id, 'SUPERVISOR');
      for (const route of [path, simulation]) {
        await http().post(route).send({}).expect(401);
        await http().post(route).set('Authorization', 'Bearer invalid').send({}).expect(401);
      }
      for (const token of [staff, supervisor, revokedToken, otherPrimary, await authorization(collaboratorAdmin.account.id)]) {
        await http().post(path).set('Authorization', token).send({}).expect(403);
      }
      await http().post(retryPath(unrelated.event.id, refund.id)).set('Authorization', otherPrimary).send({}).expect(404);
      await http().post(retryPath(f.event.id, 'bad')).set('Authorization', primary).send({}).expect(400);
      for (const body of [{ amount: '0.01' }, { currency: 'USD' }, { paymentId: randomUUID() }, { providerRefundRef: 'extra' }]) {
        await http().post(path).set('Authorization', primary).send(body).expect(400);
      }
      for (const token of [primary, supervisor, await authorization(f.student.account.id)]) {
        await http().post(simulation).set('Authorization', token).send({ outcome: 'SUCCEEDED' }).expect(403);
      }
      await prisma.account.update({ where: { id: f.admin.deanship.id }, data: { status: 'DISABLED' } });
      await http().post(simulation).set('Authorization', staff).send({ outcome: 'SUCCEEDED' }).expect(401);
      await prisma.account.update({ where: { id: f.admin.deanship.id }, data: { status: 'ACTIVE' } });
      for (const body of [{}, { outcome: 'REFUNDED' }, { outcome: 'SUCCEEDED', amount: '0.01' }]) {
        await http().post(simulation).set('Authorization', staff).send(body).expect(400);
      }
      await http().post(simulation).set('Authorization', staff).send({ outcome: 'SUCCEEDED' }).expect(409);
      const callback = provider.createSignedRefundEvent({
        providerRefundRef: randomUUID(), operationId: `internal-refund-initiation:${randomUUID()}`,
        outcome: 'SUCCEEDED', amount: '20.00', currency: 'ILS', occurredAt: await clock(),
      });
      for (const [key, value, restored] of [
        ['NODE_ENV', 'production', 'test'], ['ENABLE_PAYMENT_SIMULATION', 'false', 'true'],
      ]) {
        const original = process.env[key];
        try {
          config.set(key, value);
          await http().post(simulation).set('Authorization', staff).send({ outcome: 'SUCCEEDED' }).expect(404);
          await http().post(path).set('Authorization', primary).send({}).expect(404);
          const result = await http().post(callbackRoute).send(callback).expect(404);
          expect(result.body.message).toBe('Refund simulation is unavailable.');
        } finally {
          config.set(key, restored);
          if (original === undefined) delete process.env[key];
          else process.env[key] = original;
        }
      }
      expect(await participation(f)).toEqual(snapshot);
      await appoint(f, true);
      await http().post(path).set('Authorization', await authorization(f.student.account.id)).send({}).expect(403);
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(0);
    });

    it('T30 isolates two captured historical obligations and blocks re-registration until both settle', async () => {
      const f = await registrationFixture();
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const { online, provider, callbacks } = eventOnlinePaymentServices();
      const first = await online.initiateOnlinePayment(student.account.id, registration.id);
      await callbacks.processSignedEvent(await createEventProviderCallback(provider, first.attemptId, 'FAILED'));
      const second = await online.initiateOnlinePayment(student.account.id, registration.id);
      await callbacks.processSignedEvent(await createEventProviderCallback(provider, second.attemptId, 'FAILED'));
      await withdrawals.cancelRegistration(registration.id, student.account.id);
      for (const payment of [first, second]) {
        await callbacks.processSignedEvent(await createEventProviderCallback(provider, payment.attemptId, 'SUCCEEDED'));
      }
      const refundQuery = () => prisma.eventRefund.findMany({
        where: { registrationId: registration.id }, orderBy: { paymentId: 'asc' },
      });
      const obligations = await refundQuery();
      expect(obligations.map(row => row.paymentId).sort()).toEqual([first.paymentId, second.paymentId].sort());
      const registrationQuery = () => prisma.eventRegistration.findUniqueOrThrow({ where: { id: registration.id } });
      await expect(registrationService().register(f.event.id, student.account.id)).rejects.toBeInstanceOf(ConflictException);
      const before = await registrationQuery();
      expect(before).toMatchObject({ status: 'CANCELLED', generation: 1 });
      for (const [index, refund] of obligations.entries()) {
        await onlineRefunds.initiateOrRetryRefund(f.event.id, refund.id, f.admin.account.id);
        const initiated = await prisma.eventRefund.findUniqueOrThrow({ where: { id: refund.id } });
        await callback(await signed(initiated, 'SUCCEEDED')).expect(200);
        expect((await refundQuery()).map(row => row.status)).toEqual(index === 0 ? ['COMPLETED', 'REQUIRED'] : ['COMPLETED', 'COMPLETED']);
        if (index === 0) {
          expect(await registrationQuery()).toEqual(before);
          await expect(registrationService().register(f.event.id, student.account.id)).rejects.toBeInstanceOf(ConflictException);
        }
      }
      expect(await registrationQuery()).toMatchObject({ status: 'CANCELLED', generation: 1, paymentStatus: 'REFUNDED' });
      expect(await registrationService().register(f.event.id, student.account.id)).toMatchObject({
        id: registration.id, generation: 2, status: 'PENDING_PAYMENT',
      });
      const newer = await registrationQuery();
      const old = await prisma.eventRefund.findUniqueOrThrow({ where: { id: obligations[0].id } });
      await callback(await signed(old, 'SUCCEEDED')).expect(200);
      expect(await registrationQuery()).toEqual(newer);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it.each(['registration deadline', 'event start'] as const)(
      'rejects ordinary cancellation at exact %s equality',
      async boundary => {
        const f = await registrationFixture({ isFree: true });
        const student = await createStudent();
        const registration = await registrationService().register(f.event.id, student.account.id);
        const record = () => prisma.eventRegistration.findUniqueOrThrow({
          where: { id: registration.id }, include: { history: { orderBy: { id: 'asc' } } },
        });
        const before = await record();
        const at = new Date((await clock()).getTime() + DAY_MS);
        await prisma.event.update({ where: { id: f.event.id }, data: boundary === 'event start'
          ? { startsAt: at } : { registrationDeadlineAt: at },
        });
        // Control only the time returned to the locked transaction.
        const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(at);
        try {
          await expect(withdrawals.cancelRegistration(registration.id, student.account.id)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'REGISTRATION_DEADLINE_PASSED' }),
          });
        } finally {
          time.mockRestore();
        }
        expect(await record()).toEqual(before);
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      },
    );

    it('rejects a withdrawal decision at exact cutoff equality', async () => {
      const f = await captured();
      const withdrawal = await requested(f);
      const before = await participation(f);
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(withdrawal.deadlineAt);
      try {
        await expect(approve(f, withdrawal.id)).rejects.toBeInstanceOf(ConflictException);
      } finally {
        time.mockRestore();
      }
      expect(await participation(f)).toEqual({
        ...before,
        withdrawalRequests: [{ ...before.withdrawalRequests[0], status: 'EXPIRED', updatedAt: expect.any(Date) }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('rejects cash refund collection at exact cutoff equality', async () => {
      const f = await registrationFixture();
      const { student, registration, payment } = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, payment.id);
      const withdrawal = await withdrawals.requestWithdrawal(registration.id, student.account.id);
      await withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, 'APPROVE');
      const refund = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: payment.id } });
      const before = await refund();
      const refundService = app.get(EventRefundsService);
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(withdrawal.deadlineAt);
      try {
        await expect(refundService.confirmCashRefund(f.event.id, before.id, f.admin.account.id))
          .rejects.toBeInstanceOf(ConflictException);
        const listing = await refundService.listRefunds(f.event.id, f.admin.account.id, { page: 1, limit: 1 });
        expect(listing.refunds).toEqual([expect.objectContaining({ id: before.id, canConfirmCash: false })]);
      } finally {
        time.mockRestore();
      }
      expect(await refund()).toEqual({ ...before, status: 'EXPIRED', updatedAt: expect.any(Date) });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('T32 denies new withdrawals and decisions after cutoff while preserving timely requests', async () => {
      const existing = await captured();
      const withdrawal = await requested(existing);
      const newcomer = await captured();
      const elapsed = new Date((await clock()).getTime() - 1000);
      await moveEventPaymentDeadline(existing.event.id, elapsed);
      await moveEventPaymentDeadline(newcomer.event.id, elapsed);
      const before = await participation(existing);
      const newBefore = await participation(newcomer);
      await expect(approve(existing, withdrawal.id)).rejects.toBeInstanceOf(ConflictException);
      await expect(requested(newcomer)).rejects.toBeInstanceOf(ConflictException);
      expect(await participation(existing)).toEqual({
        ...before,
        withdrawalRequests: [{ ...before.withdrawalRequests[0], status: 'EXPIRED', updatedAt: expect.any(Date) }],
      });
      expect(await participation(newcomer)).toEqual(newBefore);
    });

    it('T32 denies recovery when the recorded approval was at its deadline', async () => {
      const f = await captured();
      const withdrawal = await requested(f);
      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: f.payment.paymentId } });
      await prisma.payment.update({ where: { id: payment.id }, data: { providerPaymentId: `invalid-${randomUUID()}` } });
      await approve(f, withdrawal.id);
      await prisma.payment.update({ where: { id: payment.id }, data: { providerPaymentId: payment.providerPaymentId } });
      const refund = await getRefund(f);
      expect(refund).toMatchObject({ status: 'REQUIRED', currentOperationId: null });
      await prisma.eventWithdrawalRequest.update({
        where: { id: withdrawal.id }, data: { deadlineAt: refund.requestedAt, decidedAt: refund.requestedAt },
      });
      await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1000));
      const before = await participation(f);
      await expect(retry(f, refund)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'REFUND_NOT_DUE' }),
      });
      expect(await participation(f)).toEqual(before);
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(0);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('T30 recovers a legacy processing refund from its single persisted operation', async () => {
      const f = await captured();
      const { refund } = await processing(f);
      const event = await signed(refund, 'SUCCEEDED');
      const legacyEnvelope = JSON.parse(event.payload);
      delete legacyEnvelope.operationId;
      await prisma.eventRefund.update({ where: { id: refund.id }, data: { currentOperationId: null } });
      const before = await participation(f);
      await callback(sign(JSON.stringify(legacyEnvelope))).expect(400);
      await http().post(simulationPath(refund.id)).set('Authorization', await authorization(f.admin.deanship.id, 'DEANSHIP'))
        .send({ outcome: 'SUCCEEDED' }).expect(409);
      expect(await retry(f, refund)).toMatchObject({ status: 'PROCESSING', existingRefund: true });
      const recovered = await participation(f);
      expect(recovered).toEqual({
        ...before,
        refunds: [{ ...before.refunds[0], currentOperationId: refund.currentOperationId, updatedAt: expect.any(Date) }],
      });
      expect(await ledger(f, 'REFUND_INITIATED')).toHaveLength(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await http().post(simulationPath(refund.id)).set('Authorization', await authorization(f.admin.deanship.id, 'DEANSHIP'))
        .send({ outcome: 'SUCCEEDED' }).expect(201);
      expect(await participation(f)).toMatchObject({
        status: 'CANCELLED', paymentStatus: 'REFUNDED', refunds: [{ id: refund.id, status: 'COMPLETED' }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });
  });

  describe('Sprint 9E-D - recovery, expiration and cash receipts', () => {
    let app: INestApplication;
    let withdrawals: EventWithdrawalsService;
    let refunds: EventRefundsService;
    let expiration: EventWithdrawalExpirationService;
    let onlineRefunds: EventOnlineRefundsService;
    let config: ConfigService;
    const now = async () => (await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0].now;
    const http = () => request(app.getHttpServer());

    beforeAll(async () => {
      const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = trackTestDatabaseResource(module.createNestApplication({ logger: false }), application => application.close());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      config = app.get(ConfigService);
      const previous = process.env.ENABLE_PAYMENT_SIMULATION;
      config.set('ENABLE_PAYMENT_SIMULATION', 'true');
      if (previous === undefined) delete process.env.ENABLE_PAYMENT_SIMULATION;
      else process.env.ENABLE_PAYMENT_SIMULATION = previous;
      await app.init();
      withdrawals = app.get(EventWithdrawalsService);
      refunds = app.get(EventRefundsService);
      expiration = app.get(EventWithdrawalExpirationService);
      onlineRefunds = app.get(EventOnlineRefundsService);
    });

    afterAll(async () => { await closeTestDatabaseResource(app); });

    const state = (id: string) => prisma.eventRegistration.findUniqueOrThrow({
      where: { id },
      include: {
        history: { orderBy: { id: 'asc' } },
        invitations: { orderBy: { id: 'asc' } },
        payments: { orderBy: { id: 'asc' }, include: { attempts: { orderBy: { id: 'asc' } } } },
        refunds: { orderBy: { id: 'asc' } },
        withdrawalRequests: { orderBy: { id: 'asc' } },
      },
    });

    async function auth(id: string, role = 'STUDENT') {
      const token = await new JwtService().signAsync({ sub: id, role, purpose: 'access' }, {
        secret: config.getOrThrow('JWT_ACCESS_SECRET'), expiresIn: '5m',
      });
      return `Bearer ${token}`;
    }

    async function cash(approve = true) {
      const f = await registrationFixture({ capacity: 1 });
      const attendee = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id);
      const withdrawal = await withdrawals.requestWithdrawal(attendee.registration.id, attendee.student.account.id);
      if (approve) await withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, 'APPROVE');
      const invitation = await prisma.eventInvitation.findFirstOrThrow({ where: {
        eventId: f.event.id, registrationId: attendee.registration.id, generation: 1, kind: 'QR', revokedAt: null,
      } });
      return { ...f, ...attendee, withdrawal, invitation };
    }

    async function close(eventId: string) {
      await moveEventPaymentDeadline(eventId, new Date((await now()).getTime() - 1000));
    }

    async function onlineApproval() {
      const f = await registrationFixture({ capacity: 1 });
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const { online, provider, callbacks } = eventOnlinePaymentServices();
      const payment = await online.initiateOnlinePayment(student.account.id, registration.id);
      await callbacks.processSignedEvent(await createEventProviderCallback(provider, payment.attemptId, 'SUCCEEDED'));
      const withdrawal = await withdrawals.requestWithdrawal(registration.id, student.account.id);
      const original = await prisma.payment.findUniqueOrThrow({ where: { id: payment.paymentId } });
      await prisma.payment.update({ where: { id: original.id }, data: { providerPaymentId: `invalid-${randomUUID()}` } });
      await withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, 'APPROVE');
      await prisma.payment.update({ where: { id: original.id }, data: { providerPaymentId: original.providerPaymentId } });
      const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: original.id } });
      expect(refund).toMatchObject({ status: 'REQUIRED', providerRefundRef: null, currentOperationId: null });
      return { ...f, student, registration, payment, withdrawal, refund };
    }

    async function prioritize(f: Awaited<ReturnType<typeof onlineApproval>>) {
      // Put only this run's fixture ahead of accumulated rows in the global worker.
      const [oldest] = await prisma.$queryRaw<{ at: Date }[]>`
        SELECT coalesce(min("requestedAt"), clock_timestamp()) - interval '1 day' AS at FROM "EventRefund"
      `;
      await prisma.eventWithdrawalRequest.update({
        where: { id: f.withdrawal.id }, data: { requestedAt: oldest.at, decidedAt: oldest.at },
      });
      await prisma.eventRefund.update({ where: { id: f.refund.id }, data: { requestedAt: oldest.at } });
    }

    it('T31 expires an uncollected cash obligation exactly at the earliest cutoff, once across workers', async () => {
      const f = await cash();
      const earlier = new Date((await now()).getTime() + DAY_MS);
      await moveEventPaymentDeadline(f.event.id, earlier);
      const before = await state(f.registration.id);
      const time = jest.spyOn(eventClock, 'getEventTransactionTime')
        .mockResolvedValue(new Date(earlier.getTime() - 1));
      try {
        expect(await expiration.expireEventWithdrawals(f.event.id)).toBe(0);
        time.mockResolvedValue(earlier);
        const counts = await Promise.all([
          expiration.expireEventWithdrawals(f.event.id), expiration.expireEventWithdrawals(f.event.id),
        ]);
        expect(counts.sort()).toEqual([0, 1]);
      } finally { time.mockRestore(); }
      const after = await state(f.registration.id);
      expect(after).toEqual({
        ...before,
        refunds: [{ ...before.refunds[0], status: 'EXPIRED', updatedAt: expect.any(Date) }],
        withdrawalRequests: [{ ...before.withdrawalRequests[0], status: 'EXPIRED', updatedAt: expect.any(Date) }],
      });
      expect(after).toMatchObject({
        status: 'CONFIRMED', generation: 1, paymentStatus: 'PAID',
        refunds: [{ completedAt: null, completedById: null }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it.each(['withdrawal list', 'refund list', 'student detail', 'student multi-event list'] as const)(
      'T31 lazily expires due withdrawals on %s',
      async route => {
        const f = await cash(route === 'refund list');
        const second = await registrationFixture({ isFree: true });
        const secondRegistration = await registrationService().register(second.event.id, f.student.account.id);
        const earlier = await state(f.registration.id);
        await close(f.event.id);
        if (route === 'withdrawal list') {
          const result = await withdrawals.listWithdrawals(f.event.id, f.admin.account.id, { page: 1, limit: 10 });
          expect(result.withdrawals).toEqual([expect.objectContaining({ status: 'EXPIRED' })]);
        } else if (route === 'refund list') {
          const result = await refunds.listRefunds(f.event.id, f.admin.account.id, { page: 1, limit: 10, status: 'EXPIRED' });
          expect(result.refunds).toEqual([expect.objectContaining({ status: 'EXPIRED', canConfirmCash: false })]);
        } else if (route === 'student detail') {
          const result = await http().get(`/event-registrations/${f.registration.id}`)
            .set('Authorization', await auth(f.student.account.id)).expect(200);
          expect(result.body).toMatchObject({ withdrawalSummary: { status: 'EXPIRED' }, canRequestWithdrawal: false });
        } else {
          const result = await http().get('/students/me/registrations')
            .set('Authorization', await auth(f.student.account.id)).expect(200);
          expect(result.body).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: f.registration.id, withdrawalSummary: expect.objectContaining({ status: 'EXPIRED' }) }),
            expect.objectContaining({ id: secondRegistration.id, status: 'CONFIRMED' }),
          ]));
        }
        const after = await state(f.registration.id);
        expect(after).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID',
          withdrawalRequests: [{ id: f.withdrawal.id, status: 'EXPIRED', completedAt: null }],
        });
        expect(after.payments).toEqual(earlier.payments);
        expect(after.invitations).toEqual(earlier.invitations);
        expect(after.history).toEqual(earlier.history);
      },
    );

    it('T31 persists authorized late-decision expiration even when the decision is rejected', async () => {
      const f = await cash(false);
      await close(f.event.id);
      await expect(withdrawals.decideWithdrawal(f.event.id, f.withdrawal.id, f.admin.account.id, 'APPROVE'))
        .rejects.toBeInstanceOf(ConflictException);
      expect(await state(f.registration.id)).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID', refunds: [],
        withdrawalRequests: [{ id: f.withdrawal.id, status: 'EXPIRED' }],
      });
    });

    it('T31 unauthorized decisions cannot mutate another event withdrawal', async () => {
      const f = await cash(false);
      const unrelated = await createStudent();
      await close(f.event.id);
      const before = await state(f.registration.id);
      await http().patch(`/events/${f.event.id}/withdrawals/${f.withdrawal.id}/decision`)
        .set('Authorization', await auth(unrelated.account.id)).send({ decision: 'APPROVE' }).expect(403);
      expect(await state(f.registration.id)).toEqual(before);
    });

    it('T31 keeps material-change and historical-generation requests outside ordinary expiration', async () => {
      for (const kind of ['MATERIAL_CHANGE', 'HISTORICAL'] as const) {
        const f = await cash(false);
        if (kind === 'MATERIAL_CHANGE') {
          await prisma.eventWithdrawalRequest.update({ where: { id: f.withdrawal.id }, data: { kind } });
        } else {
          await prisma.eventRegistration.update({ where: { id: f.registration.id }, data: { generation: 2 } });
        }
        await close(f.event.id);
        const before = await state(f.registration.id);
        expect(await expiration.expireEventWithdrawals(f.event.id)).toBe(0);
        expect(await state(f.registration.id)).toEqual(before);
      }
    });

    it('T31 expires cash rather than recording repayment when expiration races late confirmation', async () => {
      const f = await cash();
      const before = await state(f.registration.id);
      await close(f.event.id);
      const [settle, worker] = await Promise.allSettled([
        refunds.confirmCashRefund(f.event.id, before.refunds[0].id, f.admin.account.id),
        expiration.expireEventWithdrawals(f.event.id),
      ]);
      expect(settle).toEqual({ status: 'rejected', reason: expect.any(ConflictException) });
      expect(worker).toEqual({ status: 'fulfilled', value: 1 });
      const after = await state(f.registration.id);
      expect(after).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID',
        refunds: [{ status: 'EXPIRED', completedAt: null }],
        withdrawalRequests: [{ status: 'EXPIRED' }],
      });
      expect(after.payments).toEqual(before.payments);
      expect(after.history).toEqual(before.history);
    });

    it('T31 organizer conversion racing expiration keeps one payable conversion refund', async () => {
      const f = await cash();
      const before = await state(f.registration.id);
     await close(f.event.id);

      await Promise.all([
        expiration.expireEventWithdrawals(f.event.id),
        convertAttendeeThroughCollaboration(
          f,
          f.student.student.id,
        ),
      ]);
      const after = await state(f.registration.id);
      expect(after).toMatchObject({
        status: 'CONFIRMED', participationType: 'ORGANIZER', generation: 2, paymentStatus: 'NOT_REQUIRED',
        refunds: [{ id: before.refunds[0].id, reason: 'ORGANIZER_CONVERSION', status: 'REQUIRED',
          amount: before.refunds[0].amount, generation: 1, idempotencyKey: before.refunds[0].idempotencyKey }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('E-C07 recovers committed online approvals after cutoff and serializes recovery with a manual retry', async () => {
      const recovered = await onlineApproval();
      await prioritize(recovered);
      await close(recovered.event.id);
      expect(await expiration.expireEventWithdrawals(recovered.event.id)).toBe(0);
      expect(await onlineRefunds.recoverApprovedRefunds(1)).toBe(1);
      const racing = await onlineApproval();
      await prioritize(racing);
      await close(racing.event.id);
      await Promise.all([
        onlineRefunds.recoverApprovedRefunds(1), onlineRefunds.recoverApprovedRefunds(1),
        onlineRefunds.initiateOrRetryRefund(racing.event.id, racing.refund.id, racing.admin.account.id),
      ]);
      for (const f of [recovered, racing]) {
        const after = await state(f.registration.id);
        expect(after).toMatchObject({
          status: 'CONFIRMED', paymentStatus: 'PAID', payments: [{ status: 'CONFIRMED' }],
          refunds: [{ id: f.refund.id, status: 'PROCESSING', completedAt: null, currentOperationId: expect.any(String) }],
          withdrawalRequests: [{ status: 'APPROVED' }],
        });
        const events = await prisma.paymentProviderEvent.findMany({
          where: { paymentAttemptId: f.payment.attemptId, outcome: { startsWith: 'REFUND_' } },
        });
        expect(events).toEqual([expect.objectContaining({
          outcome: 'REFUND_INITIATED', providerEventId: after.refunds[0].currentOperationId,
        })]);
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      }
    });

    it('E-C07 a revoked approver at the oldest batch position does not prevent a later eligible recovery', async () => {
      const later = await onlineApproval();
      await prioritize(later);
      const blocked = await onlineApproval();
      await prioritize(blocked);
      await prisma.clubAdminAssignment.update({ where: { id: blocked.admin.assignment.id }, data: {
        revokedAt: await now(), revokedById: blocked.admin.deanship.id,
      } });
      const before = await state(later.registration.id);
      const blockedBefore = await state(blocked.registration.id);
      const worker = new EventOnlineRefundsService(
        prisma, config, adminService, app.get(SimulatedPaymentProvider),
      );
      const findMany = prisma.eventRefund.findMany.bind(prisma.eventRefund);
      const query = jest.spyOn(prisma.eventRefund, 'findMany').mockImplementation(args =>
        findMany({ ...args, where: { AND: [args?.where ?? {}, { id: { in: [blocked.refund.id, later.refund.id] } }] } }),
      );
      try {
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
        expect(await state(blocked.registration.id)).toEqual(blockedBefore);
        expect(await worker.recoverApprovedRefunds(1)).toBe(1);
        const recovered = await state(later.registration.id);
        expect(recovered).toEqual({
          ...before,
          refunds: [{ ...before.refunds[0], status: 'PROCESSING', updatedAt: expect.any(Date),
            currentOperationId: expect.any(String), providerRefundRef: expect.any(String) }],
        });
        expect(await state(blocked.registration.id)).toEqual(blockedBefore);
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
        const replacement = await createAdmin(blocked.club.id, 'SECOND_ADMIN');
        await onlineRefunds.initiateOrRetryRefund(blocked.event.id, blocked.refund.id, replacement.account.id);
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
        expect(await state(later.registration.id)).toEqual(recovered);
      } finally {
        query.mockRestore();
        // Keep test data from taking the first position in later single-row runs.
        await prisma.eventRefund.update({ where: { id: blocked.refund.id }, data: { requestedAt: await now() } });
      }
    });

    it('D-01 records exactly one acknowledged cash receipt and capacity refund when two payments race for the last seat', async () => {
      const f = await registrationFixture({ capacity: 1 });
      const attendees = await Promise.all([createPendingCashAttendee(f.event.id), createPendingCashAttendee(f.event.id)]);
      const authorization = await auth(f.admin.account.id);
      const submit = (id: string, body: object = { cashReceived: true }) => http()
        .post(`/events/${f.event.id}/payments/${id}/confirm-cash`).set('Authorization', authorization).send(body);
      for (const body of [{ cashReceived: false }, { cashReceived: 'true' }, { cashReceived: true, amount: '0.01' }, []]) {
        await submit(attendees[0].payment.id, body).expect(400);
      }
      const results = await Promise.all(attendees.map(a => submit(a.payment.id).expect(201)));
      const loserIndex = results.findIndex(result => result.body.refundRequired === true);
      expect(loserIndex).toBeGreaterThanOrEqual(0);
      const loser = attendees[loserIndex];
      const winner = attendees[1 - loserIndex];
      const received = await state(loser.registration.id);
      expect(received).toMatchObject({
        status: 'CANCELLED', generation: 1, paymentStatus: 'FAILED', endReason: 'CAPACITY_FILLED',
        payments: [{ id: loser.payment.id, status: 'REFUND_REQUIRED', confirmedAt: expect.any(Date),
          confirmedByAccountId: f.admin.account.id, currency: 'ILS' }],
        refunds: [{ paymentId: loser.payment.id, status: 'REQUIRED', reason: 'CAPACITY', method: 'IN_PERSON', currency: 'ILS' }],
      });
      expect(received.refunds[0].amount).toEqual(received.payments[0].amount);
      expect(received.payments[0].amount.toFixed(2)).toBe(loser.payment.amount);
      expect(await state(winner.registration.id)).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID', payments: [{ status: 'CONFIRMED' }], refunds: [],
      });
      const receipts = await Promise.all([submit(loser.payment.id).expect(201), submit(loser.payment.id).expect(201)]);
      expect(receipts.map(result => result.body.refundId)).toEqual([received.refunds[0].id, received.refunds[0].id]);
      expect(await state(loser.registration.id)).toEqual(received);
      await refunds.confirmCashRefund(f.event.id, received.refunds[0].id, f.admin.account.id);
      expect(await state(loser.registration.id)).toMatchObject({
        status: 'CANCELLED', generation: 1, paymentStatus: 'REFUNDED',
        payments: [{ status: 'REFUNDED', confirmedAt: received.payments[0].confirmedAt }],
        refunds: [{ id: received.refunds[0].id, status: 'COMPLETED' }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      const repeat = await submit(loser.payment.id).expect(201);
      expect(repeat.body).toMatchObject({ refundId: received.refunds[0].id, refundRequired: false });
      expect(await prisma.membership.count({ where: { studentId: {
        in: attendees.map(a => a.student.student.id),
      } } })).toBe(0);
    });

    it('D-01 retains explicitly acknowledged cash when a separate cancellation wins first', async () => {
      const f = await registrationFixture();
      const attendee = await createPendingCashAttendee(f.event.id);
      await withdrawals.cancelRegistration(attendee.registration.id, attendee.student.account.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id, true);
      expect(await state(attendee.registration.id)).toMatchObject({
        status: 'CANCELLED', payments: [{ status: 'REFUND_REQUIRED', confirmedAt: expect.any(Date) }],
        refunds: [{ paymentId: attendee.payment.id, status: 'REQUIRED' }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it.each(['missing', 'ambiguous', 'failed'] as const)('E-C06 handles %s legacy initiation evidence', async mode => {
      const f = await onlineApproval();
      const initiate = () => onlineRefunds.initiateOrRetryRefund(f.event.id, f.refund.id, f.admin.account.id);
      await initiate();
      const read = () => prisma.eventRefund.findUniqueOrThrow({ where: { id: f.refund.id } });
      const first = await read();
      const provider = app.get(SimulatedPaymentProvider);
      const callbacks = app.get(EventRefundProviderEventsService);
      if (mode !== 'missing') {
        if (!first.currentOperationId || !first.providerRefundRef) throw new Error('Missing initiation');
        await callbacks.processSignedEvent(provider.createSignedRefundEvent({
          operationId: first.currentOperationId, providerRefundRef: first.providerRefundRef,
          outcome: 'FAILED', amount: first.amount.toFixed(2), currency: first.currency, occurredAt: await now(),
        }));
        expect((await read()).status).toBe('FAILED');
        if (mode === 'ambiguous') await initiate();
      } else {
        await prisma.paymentProviderEvent.updateMany({
          where: { paymentAttemptId: f.payment.attemptId, outcome: 'REFUND_INITIATED' }, data: { status: 'IGNORED' },
        });
      }
      await prisma.eventRefund.update({ where: { id: f.refund.id }, data: { currentOperationId: null } });
      const before = await state(f.registration.id);
      if (mode === 'failed') {
        await initiate();
        expect(await read()).toMatchObject({
          status: 'PROCESSING', providerRefundRef: first.providerRefundRef, idempotencyKey: first.idempotencyKey,
        });
        expect((await read()).currentOperationId).not.toBe(first.currentOperationId);
        expect((await read()).currentOperationId).not.toBeNull();
      } else {
        await expect(initiate()).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'REFUND_RECONCILIATION_REQUIRED' }),
        });
        expect(await state(f.registration.id)).toEqual(before);
      }
    });

    it('T31 does not expire nonvoluntary cash or failed and processing online obligations', async () => {
      const cashFixture = await cash();
      const cashState = await state(cashFixture.registration.id);
      await prisma.eventRefund.update({ where: { id: cashState.refunds[0].id }, data: { reason: 'CAPACITY' } });
      const onlineFixture = await onlineApproval();
      const { refund } = onlineFixture;
      await onlineRefunds.initiateOrRetryRefund(onlineFixture.event.id, refund.id, onlineFixture.admin.account.id);
      const active = await prisma.eventRefund.findUniqueOrThrow({ where: { id: refund.id } });
      if (!active.currentOperationId || !active.providerRefundRef) throw new Error('Missing initiation');
      for (const f of [cashFixture, onlineFixture]) {
        await close(f.event.id);
        const before = await state(f.registration.id);
        expect(await expiration.expireEventWithdrawals(f.event.id)).toBe(0);
        expect(await state(f.registration.id)).toEqual(before);
      }
      const signed = app.get(SimulatedPaymentProvider).createSignedRefundEvent({
        operationId: active.currentOperationId, providerRefundRef: active.providerRefundRef,
        amount: active.amount.toFixed(2), currency: active.currency, outcome: 'FAILED', occurredAt: await now(),
      });
      await app.get(EventRefundProviderEventsService).processSignedEvent(signed);
      const failed = await state(onlineFixture.registration.id);
      expect(failed).toMatchObject({ refunds: [{ status: 'FAILED' }], withdrawalRequests: [{ status: 'APPROVED' }] });
      expect(await expiration.expireEventWithdrawals(onlineFixture.event.id)).toBe(0);
      expect(await state(onlineFixture.registration.id)).toEqual(failed);
    });

    it('E-C07 scheduler disables test background work, prevents overlap, and waits at shutdown', async () => {
      jest.useFakeTimers();
      let release: (value: number) => void = () => {};
      const expire = jest.spyOn(expiration, 'expireDueWithdrawals').mockResolvedValue(0)
        .mockImplementationOnce(() => new Promise<number>(resolve => { release = resolve; }));
      const recover = jest.spyOn(onlineRefunds, 'recoverApprovedRefunds').mockResolvedValue(0);
     const automaticRefundSimulation = {
  completeProcessingRefunds: jest.fn().mockResolvedValue(0),
} as unknown as AutomaticRefundSimulationService;

const disabled = new EventWithdrawalRecoveryScheduler(
  expiration,
  onlineRefunds,
  new ConfigService({ NODE_ENV: 'test' }),
  automaticRefundSimulation,
);

const enabled = new EventWithdrawalRecoveryScheduler(
  expiration,
  onlineRefunds,
  new ConfigService({ NODE_ENV: 'development' }),
  automaticRefundSimulation,
);
      try {
        disabled.onApplicationBootstrap();
        await jest.advanceTimersByTimeAsync(20_000);
        expect(expire).not.toHaveBeenCalled();
        expect(recover).not.toHaveBeenCalled();
        enabled.onApplicationBootstrap();
        expect(expire).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(30_000);
        expect(expire).toHaveBeenCalledTimes(1);
        let stopped = false;
        const shutdown = enabled.onModuleDestroy().then(() => { stopped = true; });
        await Promise.resolve();
        expect(stopped).toBe(false);
        release(0);
        await shutdown;
        expect(stopped).toBe(true);
        expect(recover).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(20_000);
        expect(expire).toHaveBeenCalledTimes(1);
      } finally {
        release(0);
        await enabled.onModuleDestroy();
        await disabled.onModuleDestroy();
        expire.mockRestore();
        recover.mockRestore();
        jest.useRealTimers();
      }
    });

    it('D-03 orders the global timeout batch by timestamp and ID before limiting to 100', async () => {
      const modulePrisma = app.get(PrismaService);
      const candidates = jest.spyOn(modulePrisma.paymentAttempt, 'findMany').mockResolvedValueOnce([]);
      try {
        await app.get(SimulatedPaymentTimeoutService).reconcileTimedOutAttempts();
        expect(candidates).toHaveBeenCalledWith(expect.objectContaining({
          orderBy: [{ initiatedAt: 'asc' }, { id: 'asc' }], take: 100,
        }));
      } finally { candidates.mockRestore(); }
    });

    it('T31 expired cash refund evidence does not hide an otherwise eligible withdrawal action', async () => {
      const f = await cash();
      await close(f.event.id);
      expect(await expiration.expireEventWithdrawals(f.event.id)).toBe(1);
      await moveEventPaymentDeadline(f.event.id, new Date((await now()).getTime() + DAY_MS));
      const response = await http().get(`/event-registrations/${f.registration.id}`)
        .set('Authorization', await auth(f.student.account.id)).expect(200);
      expect(response.body).toMatchObject({
        canRequestWithdrawal: true, canPay: false, canCancel: false, withdrawalSummary: { status: 'EXPIRED' },
      });
      const fresh = await withdrawals.requestWithdrawal(f.registration.id, f.student.account.id);
      expect(fresh).toMatchObject({ status: 'REQUESTED' });
      expect(fresh.id).not.toBe(f.withdrawal.id);
      const [old] = (await state(f.registration.id)).refunds;
      await expect(refunds.confirmCashRefund(f.event.id, old.id, f.admin.account.id)).rejects.toBeInstanceOf(ConflictException);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('rejects an internal quote currency mismatch without storing invalid currency', async () => {
      const f = await registrationFixture();
      const attendee = await createPendingCashAttendee(f.event.id);
      const registration = await prisma.eventRegistration.findUniqueOrThrow({ where: { id: attendee.registration.id } });
      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: attendee.payment.id } });
      expect(() => assertEventPaymentMatchesQuote(registration, payment)).not.toThrow();
      expect(() => assertEventPaymentMatchesQuote(registration, { ...payment, currency: 'USD' }))
        .toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'PAYMENT_QUOTE_MISMATCH' }) }));
    });

    it('E-C07 global recovery guards preserve an approved obligation when simulation is disabled', async () => {
      const f = await onlineApproval();
      await prioritize(f);
      const before = await state(f.registration.id);
      for (const [key, value, restore] of [
        ['NODE_ENV', 'production', 'test'], ['ENABLE_PAYMENT_SIMULATION', 'false', 'true'],
      ]) {
        const previous = process.env[key];
        try {
          config.set(key, value);
          expect(await onlineRefunds.recoverApprovedRefunds(1)).toBe(0);
          expect(await state(f.registration.id)).toEqual(before);
        } finally {
          config.set(key, restore);
          if (previous === undefined) delete process.env[key];
          else process.env[key] = previous;
        }
      }
      await onlineRefunds.initiateOrRetryRefund(f.event.id, f.refund.id, f.admin.account.id);
    });

    it('E-D01 disabled and revoked administrators cannot expire due withdrawals', async () => {
      const f = await cash(false);
      const subject = await createAdmin(f.club.id, 'SECOND_ADMIN');
      const token = await auth(subject.account.id);
      await close(f.event.id);
      const before = await state(f.registration.id);
      const decision = () => http().patch(`/events/${f.event.id}/withdrawals/${f.withdrawal.id}/decision`)
        .set('Authorization', token).send({ decision: 'DECLINE' });
      await prisma.account.update({ where: { id: subject.account.id }, data: { status: 'DISABLED' } });
      await decision().expect(401);
      expect(await state(f.registration.id)).toEqual(before);
      await prisma.account.update({ where: { id: subject.account.id }, data: { status: 'ACTIVE' } });
      await prisma.clubAdminAssignment.update({ where: { id: subject.assignment.id }, data: {
        revokedAt: await now(), revokedById: f.admin.deanship.id,
      } });
      await decision().expect(403);
      expect(await state(f.registration.id)).toEqual(before);
    });

    it('E-C07 a replacement administrator recovers without changing the approval or assigning a seat', async () => {
      const f = await onlineApproval();
      const before = await state(f.registration.id);
      await createAdmin(f.club.id, 'SECOND_ADMIN');
      await prisma.clubAdminAssignment.update({ where: { id: f.admin.assignment.id }, data: {
        revokedAt: await now(), revokedById: f.admin.deanship.id,
      } });
      await prioritize(f);
      const evidence = await state(f.registration.id);
      const worker = new EventOnlineRefundsService(
        prisma, config, adminService, app.get(SimulatedPaymentProvider),
      );
      expect(await worker.recoverApprovedRefunds(1)).toBe(1);
      const after = await state(f.registration.id);
      expect(after.withdrawalRequests).toEqual(evidence.withdrawalRequests);
      expect(after.withdrawalRequests[0].decidedById).toBe(before.withdrawalRequests[0].decidedById);
      expect(after.payments).toEqual(before.payments);
      expect(after).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID',
        refunds: [{ id: f.refund.id, status: 'PROCESSING', completedAt: null, currentOperationId: expect.any(String) }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('E-C07 continues with the immediate next eligible row after the cursor row leaves the batch', async () => {
      const later = await onlineApproval();
      const first = await onlineApproval();
      await prioritize(later);
      await prioritize(first);
      const worker = new EventOnlineRefundsService(
        prisma, config, adminService, app.get(SimulatedPaymentProvider),
      );
      const findMany = prisma.eventRefund.findMany.bind(prisma.eventRefund);
      // Keep the real PostgreSQL cursor query, limited to the two fixtures in this test.
      const query = jest.spyOn(prisma.eventRefund, 'findMany').mockImplementation(args =>
        findMany({ ...args, where: { AND: [args?.where ?? {}, { id: { in: [first.refund.id, later.refund.id] } }] } }),
      );
      try {
        expect(await worker.recoverApprovedRefunds(1)).toBe(1);
        expect(await state(first.registration.id)).toMatchObject({ refunds: [{ status: 'PROCESSING' }] });
        expect(await worker.recoverApprovedRefunds(1)).toBe(1);
        expect(await state(later.registration.id)).toMatchObject({ refunds: [{ status: 'PROCESSING' }] });
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
      } finally {
        query.mockRestore();
        // Release an outstanding fixture for independent runs when the cursor assertion fails.
        for (const f of [first, later]) {
          await onlineRefunds.initiateOrRetryRefund(f.event.id, f.refund.id, f.admin.account.id);
        }
      }
    });

    it.each(['expired', 'new generation', 'organizer', 'freeze'] as const)(
      'D-01 records and settles acknowledged cash while preserving %s participation',
      async transition => {
        const f = await registrationFixture({ capacity: 1 });
        const attendee = await createPendingCashAttendee(f.event.id);
        const { registration, student, payment } = attendee;
        if (transition === 'expired') {
          await close(f.event.id);
          await eventPaymentExpirationService().expireRegistration(registration.id);
        } else if (transition === 'new generation') {
          await withdrawals.cancelRegistration(registration.id, student.account.id);
          await prisma.event.update({ where: { id: f.event.id }, data: { nonMemberFee: '27.00' } });
          expect(await registrationService().register(f.event.id, student.account.id)).toMatchObject({
            id: registration.id, generation: 2, amountDue: '27.00',
          });
        } else if (transition === 'organizer') {
          await convertAttendeeThroughCollaboration(
            f,
            student.student.id,
          );
          await addActiveMembership(f.club.id, student.student.id);
          await prisma.boardAppointment.create({ data: {
            clubId: f.club.id, studentId: student.student.id, position: 'Board Member',
            startDate: new Date(Date.now() - DAY_MS), endDate: new Date(Date.now() + 60 * DAY_MS),
          } });
          await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
        } else {
          await prisma.event.update({ where: { id: f.event.id }, data: { registrationFrozenAt: await now() } });
        }
        const before = await state(registration.id);
        const acknowledge = () => eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, payment.id, true);
        const [first, retry] = await Promise.all([acknowledge(), acknowledge()]);
        const recorded = await state(registration.id);
        const [obligation] = recorded.refunds;
        expect(first).toMatchObject({ refundId: obligation.id });
        expect(retry).toMatchObject({ refundId: obligation.id });
        expect(recorded.refunds).toEqual([expect.objectContaining({
          id: obligation.id, paymentId: payment.id, generation: 1, amount: before.payments[0].amount,
          currency: 'ILS', status: 'REQUIRED', reason: transition === 'organizer' ? 'ORGANIZER_CONVERSION' : 'LATE_CAPTURE',
        })]);
        expect(recorded.payments).toEqual([expect.objectContaining({
          id: payment.id, eventRegistrationGeneration: 1, confirmedAt: expect.any(Date),
          confirmedByAccountId: f.admin.account.id, amount: before.payments[0].amount, currency: 'ILS',
          status: 'REFUND_REQUIRED',
        })]);
        expect(recorded).toEqual({ ...before, payments: recorded.payments, refunds: recorded.refunds });
        expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
        await refunds.confirmCashRefund(f.event.id, obligation.id, f.admin.account.id);
        const settled = await state(registration.id);
        expect(settled).toMatchObject({
          status: before.status, participationType: before.participationType, generation: before.generation,
          paymentStatus: transition === 'expired' ? 'REFUNDED' : before.paymentStatus,
          refunds: [{ id: obligation.id, status: 'COMPLETED' }],
          payments: [{ status: 'REFUNDED', confirmedAt: recorded.payments[0].confirmedAt }],
        });
        expect(settled.history).toEqual(before.history);
        expect(await acknowledge()).toMatchObject({ refundId: obligation.id, refundRequired: false });
        expect(await state(registration.id)).toEqual(settled);
      },
    );

    it('D-01 keeps a generation financially outstanding until its last captured cash obligation is settled', async () => {
      const f = await registrationFixture({ capacity: 1 });
      const attendee = await createPendingCashAttendee(f.event.id);
      const { registration, student, payment } = attendee;
      await withdrawals.cancelRegistration(registration.id, student.account.id);
      const original = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
      const historical = await prisma.payment.create({ data: {
        eventRegistrationId: registration.id, eventRegistrationGeneration: 1,
        method: 'IN_PERSON', provider: 'MANUAL', status: 'EXPIRED',
        amount: original.amount, currency: original.currency,
      } });
      for (const id of [payment.id, historical.id]) {
        await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, id, true);
      }
      const before = await state(registration.id);
      expect(before.refunds).toHaveLength(2);
      await refunds.confirmCashRefund(f.event.id, before.refunds[0].id, f.admin.account.id);
      const partial = await state(registration.id);
      expect(partial).toMatchObject({ status: 'CANCELLED', generation: 1, paymentStatus: 'FAILED' });
      expect(partial.payments.map(p => p.status).sort()).toEqual(['REFUNDED', 'REFUND_REQUIRED']);
      expect(partial.history).toEqual(before.history);
      await refunds.confirmCashRefund(f.event.id, before.refunds[1].id, f.admin.account.id);
      const settled = await state(registration.id);
      expect(settled).toMatchObject({ status: 'CANCELLED', generation: 1, paymentStatus: 'REFUNDED' });
      expect(settled.payments.map(p => p.status)).toEqual(['REFUNDED', 'REFUNDED']);
      expect(settled.history).toEqual(before.history);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('D-01 rejects unauthorized, self and cross-event acknowledgements and conflicting receipt evidence', async () => {
      const f = await registrationFixture();
      const outside = await registrationFixture();
      const attendee = await createPendingCashAttendee(f.event.id);
      await withdrawals.cancelRegistration(attendee.registration.id, attendee.student.account.id);
      const { registration, payment } = attendee;
      const before = await state(registration.id);
      const path = (eventId: string) => `/events/${eventId}/payments/${payment.id}/confirm-cash`;
      const primary = await auth(f.admin.account.id);
      const other = await auth(outside.admin.account.id);
      await http().post(path(f.event.id)).set('Authorization', other).send({ cashReceived: true }).expect(403);
      await http().post(path(outside.event.id)).set('Authorization', other).send({ cashReceived: true }).expect(404);
      expect(await state(registration.id)).toEqual(before);
      await addActiveMembership(f.club.id, attendee.student.student.id);
      const appointment = await prisma.boardAppointment.create({ data: {
        clubId: f.club.id, studentId: attendee.student.student.id, position: 'Board Member',
        startDate: new Date(Date.now() - DAY_MS), endDate: new Date(Date.now() + 60 * DAY_MS),
      } });
      await adminService.assignAdmin(f.club.id, { boardAppointmentId: appointment.id, position: 'SECOND_ADMIN' }, f.admin.deanship.id);
      await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
      const organizer = await state(registration.id);
      const self = await auth(attendee.student.account.id);
      const denied = await http().post(path(f.event.id)).set('Authorization', self).send({ cashReceived: true }).expect(403);
      expect(denied.body.code).toBe('SELF_CONFIRMATION_FORBIDDEN');
      expect(await state(registration.id)).toEqual(organizer);
      await http().post(path(f.event.id)).set('Authorization', primary).send({ cashReceived: true }).expect(201);
      const receipt = await state(registration.id);
      await prisma.eventRefund.update({ where: { id: receipt.refunds[0].id }, data: { amount: '19.00' } });
      const mismatched = await state(registration.id);
      const rejected = await http().post(path(f.event.id)).set('Authorization', primary).send({ cashReceived: true }).expect(409);
      expect(rejected.body.code).toBe('REFUND_RECONCILIATION_REQUIRED');
      expect(await state(registration.id)).toEqual(mismatched);
    });

    it('E-C07 advances past a persistently unauthorized approval and revisits it after wrapping', async () => {
      const later = await onlineApproval();
      const blocked = await onlineApproval();
      await prioritize(later);
      await prioritize(blocked);
      const receipt = await state(blocked.registration.id);
      await prisma.clubAdminAssignment.update({ where: { id: blocked.admin.assignment.id }, data: {
        revokedAt: await now(), revokedById: blocked.admin.deanship.id,
      } });
      const worker = new EventOnlineRefundsService(
        prisma, config, adminService, app.get(SimulatedPaymentProvider),
      );
      const findMany = prisma.eventRefund.findMany.bind(prisma.eventRefund);
      const query = jest.spyOn(prisma.eventRefund, 'findMany').mockImplementation(args =>
        findMany({ ...args, where: { AND: [args?.where ?? {}, { id: { in: [blocked.refund.id, later.refund.id] } }] } }),
      );
      try {
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
        expect(await state(blocked.registration.id)).toEqual(receipt);
        expect(await worker.recoverApprovedRefunds(1)).toBe(1);
        expect(await state(later.registration.id)).toMatchObject({ refunds: [{ status: 'PROCESSING' }] });
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
        await createAdmin(blocked.club.id, 'SECOND_ADMIN');
        expect(await worker.recoverApprovedRefunds(1)).toBe(1);
        const recovered = await state(blocked.registration.id);
        expect(recovered.withdrawalRequests).toEqual(receipt.withdrawalRequests);
        expect(recovered).toMatchObject({
          status: 'CONFIRMED', paymentStatus: 'PAID', refunds: [{ status: 'PROCESSING', completedAt: null }],
        });
      } finally {
        query.mockRestore();
      }
    });

    it('E-C07 uses refund UUID order when eligible approvals have the same requestedAt', async () => {
      const rows = [await onlineApproval(), await onlineApproval()]
        .sort((left, right) => left.refund.id.localeCompare(right.refund.id));
      const requestedAt = await now();
      await prisma.eventRefund.updateMany({
        where: { id: { in: rows.map(row => row.refund.id) } },
        data: { requestedAt },
      });
      const worker = new EventOnlineRefundsService(
        prisma, config, adminService, app.get(SimulatedPaymentProvider),
      );
      const findMany = prisma.eventRefund.findMany.bind(prisma.eventRefund);
      const query = jest.spyOn(prisma.eventRefund, 'findMany').mockImplementation(args =>
        findMany({ ...args, where: { AND: [args?.where ?? {}, { id: { in: rows.map(row => row.refund.id) } }] } }),
      );
      try {
        expect(await worker.recoverApprovedRefunds(1)).toBe(1);
        expect(await state(rows[0].registration.id)).toMatchObject({ refunds: [{ status: 'PROCESSING' }] });
        expect(await state(rows[1].registration.id)).toMatchObject({ refunds: [{ status: 'REQUIRED' }] });
        expect(await worker.recoverApprovedRefunds(1)).toBe(1);
        expect(await state(rows[1].registration.id)).toMatchObject({ refunds: [{ status: 'PROCESSING' }] });
        expect(await worker.recoverApprovedRefunds(1)).toBe(0);
      } finally {
        query.mockRestore();
      }
    });

    it('D-01 preserves historical cash when its acknowledgement races a newer online capture', async () => {
      const f = await registrationFixture({ capacity: 1 });
      const { registration, student, payment } = await createPendingCashAttendee(f.event.id);
      await withdrawals.cancelRegistration(registration.id, student.account.id);
      expect(await registrationService().register(f.event.id, student.account.id))
        .toMatchObject({ id: registration.id, generation: 2, status: 'PENDING_PAYMENT' });
      const { online, provider, callbacks } = eventOnlinePaymentServices();
      const current = await online.initiateOnlinePayment(student.account.id, registration.id);
      const callback = await createEventProviderCallback(provider, current.attemptId, 'SUCCEEDED');
      const [receipt, capture] = await Promise.all([
        eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, payment.id, true),
        callbacks.processSignedEvent(callback),
      ]);
      expect(receipt).toMatchObject({ refundRequired: true });
      expect(capture).toMatchObject({ eventStatus: 'APPLIED', paymentStatus: 'CONFIRMED' });
      const paid = await state(registration.id);
      expect(paid).toMatchObject({ generation: 2, status: 'CONFIRMED', paymentStatus: 'PAID' });
      expect(paid.payments).toEqual(expect.arrayContaining([
        expect.objectContaining({
          id: payment.id, eventRegistrationGeneration: 1, status: 'REFUND_REQUIRED',
          confirmedAt: expect.any(Date), confirmedByAccountId: f.admin.account.id, amount: expect.anything(), currency: 'ILS',
        }),
        expect.objectContaining({
          id: current.paymentId, eventRegistrationGeneration: 2, status: 'CONFIRMED',
          attempts: [expect.objectContaining({ id: current.attemptId, status: 'SUCCEEDED' })],
        }),
      ]));
      expect(paid.payments).toHaveLength(2);
      const oldCash = paid.payments.find(row => row.id === payment.id);
      expect(oldCash?.amount.toFixed(2)).toBe(payment.amount);
      expect(paid.refunds).toEqual([expect.objectContaining({
        paymentId: payment.id, generation: 1, reason: 'LATE_CAPTURE', status: 'REQUIRED',
        currency: 'ILS', amount: oldCash?.amount,
      })]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await refunds.confirmCashRefund(f.event.id, paid.refunds[0].id, f.admin.account.id);
      const settled = await state(registration.id);
      expect(settled).toEqual({
        ...paid,
        refunds: [expect.objectContaining({ id: paid.refunds[0].id, status: 'COMPLETED' })],
        payments: paid.payments.map(row => row.id === payment.id
          ? expect.objectContaining({ id: row.id, status: 'REFUNDED', confirmedAt: row.confirmedAt })
          : row),
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      expect(await prisma.paymentProviderEvent.count({
        where: { paymentAttemptId: current.attemptId, outcome: 'SUCCEEDED' },
      })).toBe(1);
    });
  });


  describe('Sprint 9F-A/B - whole-event cancellation', () => {
    let app: INestApplication;
    let cancellations: EventCancellationService;
    let withdrawals: EventWithdrawalsService;
    let refunds: EventRefundsService;
    const http = () => request(app.getHttpServer());
    const readEvent = (id: string) => prisma.event.findUniqueOrThrow({ where: { id } });
    const readRequest = (id: string) => prisma.eventCancellationRequest.findUniqueOrThrow({ where: { id } });
    const registrationState = (id: string) => prisma.eventRegistration.findUniqueOrThrow({
      where: { id },
      include: {
        history: { orderBy: { id: 'asc' } },
        payments: { orderBy: { id: 'asc' }, include: { attempts: true } },
        refunds: { orderBy: { id: 'asc' } }, invitations: true, withdrawalRequests: true,
      },
    });
    const clock = async () => (await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0].now;

    beforeAll(async () => {
      const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = trackTestDatabaseResource(module.createNestApplication({ logger: false }), application => application.close());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();
      cancellations = app.get(EventCancellationService);
      withdrawals = app.get(EventWithdrawalsService);
      refunds = app.get(EventRefundsService);
    });

    afterAll(async () => { await closeTestDatabaseResource(app); });

    async function auth(id: string, role = 'STUDENT') {
      const token = await new JwtService().signAsync({ sub: id, role, purpose: 'access' }, {
        secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '5m',
      });
      return `Bearer ${token}`;
    }

    type Fixture = Awaited<ReturnType<typeof registrationFixture>>;
    const formal = (f: Fixture) => cancellations.requestCancellation(f.event.id, f.admin.account.id, 'Venue unavailable');
    const recommend = (f: Fixture) => cancellations.requestCancellation(f.event.id, f.reviewer.account.id, 'Supervisor recommendation');
    const cancelEvent = (f: Fixture, reason = 'Venue withdrawn') =>
      cancellations.cancelDirectly(f.event.id, f.admin.deanship.id, reason);

    async function addCollaboration(f: Fixture) {
      const club = await createClub();
      const admin = await createAdmin(club.id);
      const collaboration = await prisma.eventClub.create({ data: {
        eventId: f.event.id, clubId: club.id, status: 'ACCEPTED', acceptedRevision: 1,
        invitedByAccountId: f.admin.account.id, respondedByAccountId: admin.account.id, respondedAt: await clock(),
      } });
      return { club, admin, collaboration };
    }

    async function cashAttendee(f: Fixture) {
      const attendee = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id);
      return attendee;
    }

    async function onlineAttendee(f: Fixture, capture: boolean) {
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const payments = eventOnlinePaymentServices();
      const payment = await payments.online.initiateOnlinePayment(student.account.id, registration.id);
      const success = await createEventProviderCallback(payments.provider, payment.attemptId, 'SUCCEEDED');
      if (capture) await payments.callbacks.processSignedEvent(success);
      return { student, registration, payment, success, ...payments };
    }

    const issuedInvitation = (eventId: string, registrationId: string) =>
      prisma.eventInvitation.findFirstOrThrow({ where: {
        eventId, registrationId, generation: 1, kind: 'QR', revokedAt: null,
      } });

    it('T35 exposes the five HTTP routes with authenticated role and request validation', async () => {
      const f = await registrationFixture();
      const collaborator = await addCollaboration(f);
      const unrelated = await createStudent();
      const path = `/events/${f.event.id}`;
      const admin = await auth(f.admin.account.id);
      const deanship = await auth(f.admin.deanship.id, 'DEANSHIP');
      const supervisor = await auth(f.reviewer.account.id, 'SUPERVISOR');
      const collab = await auth(collaborator.admin.account.id);
      const outsider = await auth(unrelated.account.id);
      const secretLink = 'https://meeting.example.test/private-cancellation-fixture';
      await prisma.event.update({ where: { id: f.event.id }, data: { meetingLink: secretLink } });
      const formalResponse = await http().post(`${path}/cancellation-requests`).set('Authorization', admin)
        .send({ reason: '  Primary request  ' }).expect(201);
      const reference = formalResponse.body.request.id;
      expect(formalResponse.body.request).toMatchObject({
        kind: 'FORMAL', status: 'REQUESTED', reason: 'Primary request', requesterAccountId: f.admin.account.id,
      });
      const recommendation = await http().post(`${path}/cancellation-requests`).set('Authorization', collab)
        .send({ reason: 'Collaborator request' }).expect(201);
      const recommendationId = recommendation.body.request.id;
      expect(recommendation.body.request).toMatchObject({
        kind: 'RECOMMENDATION', requesterClubId: collaborator.club.id, requesterAccountId: collaborator.admin.account.id,
      });
      const supervisorRequest = await http().post(`${path}/cancellation-requests`).set('Authorization', supervisor)
        .send({ reason: 'Supervisor request' }).expect(201);
      expect(supervisorRequest.body.request).toMatchObject({ kind: 'RECOMMENDATION', requesterAccountId: f.reviewer.account.id });
      const organizerRoute = `${path}/cancellation-requests/${recommendationId}/organizer-decision`;
      const deanshipRoute = `${path}/cancellation-requests/${reference}/deanship-decision`;
      for (const invoke of [
        () => http().post(`${path}/cancellation-requests`).send({ reason: 'New reason' }),
        () => http().get(`${path}/cancellation-requests`),
        () => http().patch(organizerRoute).send({ decision: 'DECLINE' }),
        () => http().patch(deanshipRoute).send({ decision: 'DECLINE' }),
        () => http().post(`${path}/cancel`).send({ reason: 'New reason' }),
      ]) await invoke().expect(401);

      await http().post(`${path}/cancellation-requests`).set('Authorization', outsider).send({ reason: 'No access' }).expect(403);
      await http().get(`${path}/cancellation-requests`).set('Authorization', outsider).expect(403);
      await http().patch(organizerRoute).set('Authorization', collab).send({ decision: 'DECLINE' }).expect(403);
      await http().patch(organizerRoute).set('Authorization', supervisor).send({ decision: 'DECLINE' }).expect(403);
      await http().patch(deanshipRoute).set('Authorization', admin).send({ decision: 'APPROVE' }).expect(403);
      await http().post(`${path}/cancel`).set('Authorization', admin).send({ reason: 'No authority' }).expect(403);

      await http().post('/events/no-id/cancellation-requests').set('Authorization', admin).send({ reason: 'Invalid ID' }).expect(400);
      await http().patch(`${path}/cancellation-requests/no-id/organizer-decision`).set('Authorization', admin)
        .send({ decision: 'DECLINE' }).expect(400);
      await http().patch(deanshipRoute).set('Authorization', deanship).send({ decision: 'FORWARD' }).expect(400);
      await http().patch(organizerRoute).set('Authorization', admin).send({ decision: 'APPROVE' }).expect(400);
      await http().patch(organizerRoute).set('Authorization', admin).send({ decision: 'DECLINE', actorId: unrelated.account.id }).expect(400);
      for (const body of [{}, { reason: '  ' }, { reason: 'x'.repeat(1001) }, { reason: 10 }, { reason: 'Valid', extra: true }, []]) {
        await http().post(`${path}/cancel`).set('Authorization', deanship).send(body).expect(400);
      }
      for (const query of [{ page: '0' }, { limit: '101' }, { page: 'x' }, { extra: 'true' }]) {
        await http().get(`${path}/cancellation-requests`).set('Authorization', admin).query(query).expect(400);
      }

      const ordered = [
        [admin, 3], [deanship, 3], [collab, 1], [supervisor, 1],
      ] as const;
      for (const [token, total] of ordered) {
        const response = await http().get(`${path}/cancellation-requests`).set('Authorization', token)
          .query({ page: 1, limit: 2 }).expect(200);
        expect(response.body).toMatchObject({ total, page: 1, limit: 2 });
        expect(response.body.items).toHaveLength(Math.min(total, 2));
        expect(response.text).not.toMatch(/passwordHash|accessToken|refreshToken|providerRefundRef/);
        expect(response.text).not.toContain(secretLink);
      }
      const organizerDecision = await http().patch(organizerRoute).set('Authorization', admin)
        .send({ decision: 'DECLINE', note: 'Primary recommends continuing' }).expect(200);
      expect(organizerDecision.body.request).toMatchObject({ organizerDecisionNote: 'Primary recommends continuing' });
      const declined = await http().patch(deanshipRoute).set('Authorization', deanship)
        .send({ decision: 'DECLINE', note: 'Venue replacement available' }).expect(200);
      expect(declined.body).toMatchObject({ event: { status: 'PUBLISHED' }, request: { deanshipDecisionNote: 'Venue replacement available' } });
      expect(declined.text).not.toContain(secretLink);
      expect(await readEvent(f.event.id)).toMatchObject({ status: 'PUBLISHED', registrationOpen: true, registrationFrozenAt: null });

      const cancelled = await http().post(`${path}/cancel`).set('Authorization', deanship)
        .send({ reason: '  Safety closure  ' }).expect(201);
      expect(cancelled.body.event).toMatchObject({
        status: 'CANCELLED', cancellationReason: 'Safety closure', cancelledByAccountId: f.admin.deanship.id,
      });
      expect(cancelled.text).not.toMatch(/meetingLink|passwordHash|providerRefundRef/);
      expect(cancelled.text).not.toContain(secretLink);
      expect(await readRequest(recommendationId)).toMatchObject({ status: 'SUPERSEDED', organizerDecisionNote: 'Primary recommends continuing' });
    });

    it('T35 denies ineffective, unrelated, disabled and stale collaboration or supervisor access', async () => {
      const f = await registrationFixture();
      const collaborator = await addCollaboration(f);
      const outsider = await registrationFixture();
      const recommendAs = (id: string) => cancellations.requestCancellation(f.event.id, id, 'Scoped reason');
      const listAs = (id: string) => cancellations.listCancellationRequests(f.event.id, id, { page: 1, limit: 10 });
      for (const id of [outsider.admin.account.id, outsider.reviewer.account.id]) {
        await expect(recommendAs(id)).rejects.toBeInstanceOf(ForbiddenException);
        await expect(listAs(id)).rejects.toBeInstanceOf(ForbiddenException);
      }
      for (const data of [
        { status: 'PENDING' as const, acceptedRevision: null },
        { status: 'DECLINED' as const, acceptedRevision: null },
        { status: 'ACCEPTED' as const, acceptedRevision: 0 },
      ]) {
        await prisma.eventClub.update({ where: { id: collaborator.collaboration.id }, data });
        await expect(recommendAs(collaborator.admin.account.id)).rejects.toBeInstanceOf(ForbiddenException);
        await expect(listAs(collaborator.admin.account.id)).rejects.toBeInstanceOf(ForbiddenException);
      }
      await createSupervisor([f.club.id]);
      await expect(recommendAs(f.reviewer.account.id)).rejects.toBeInstanceOf(ForbiddenException);
      const second = await createAdmin(f.club.id, 'SECOND_ADMIN');
      await prisma.clubAdminAssignment.update({ where: { id: second.assignment.id }, data: {
        revokedAt: await clock(), revokedById: f.admin.deanship.id,
      } });
      await expect(recommendAs(second.account.id)).rejects.toBeInstanceOf(ForbiddenException);
      const token = await auth(f.admin.account.id);
      await prisma.account.update({ where: { id: f.admin.account.id }, data: { status: 'DISABLED' } });
      await http().post(`/events/${f.event.id}/cancellation-requests`)
        .set('Authorization', token).send({ reason: 'Inactive requester' }).expect(401);
      await expect(recommendAs(f.admin.account.id)).rejects.toBeInstanceOf(ForbiddenException);
      expect(await prisma.eventCancellationRequest.count({ where: { eventId: f.event.id } })).toBe(0);
    });

    it.each([false, true])('T35 Deanship can approve an unforwarded recommendation after organizer decline = %s', async declined => {
      const f = await registrationFixture();
      const foreign = await registrationFixture();
      const { request: recommendation } = await recommend(f);
      await expect(cancellations.decideCancellation(foreign.event.id, recommendation.id, f.admin.deanship.id, 'APPROVE'))
        .rejects.toBeInstanceOf(NotFoundException);
      let organizerNote: string | null = null;
      if (declined) {
        organizerNote = 'Organizer declined';
        const first = await cancellations.decideRecommendation(f.event.id, recommendation.id, f.admin.account.id, 'DECLINE', organizerNote);
        const replay = await cancellations.decideRecommendation(f.event.id, recommendation.id, f.admin.account.id, 'DECLINE', 'Ignore replay note');
        expect(replay).toMatchObject({ request: first.request, alreadyDecided: true });
        expect(await readEvent(f.event.id)).toMatchObject({ status: 'PUBLISHED', registrationOpen: true, registrationFrozenAt: null });
      }
      const approved = await cancellations.decideCancellation(f.event.id, recommendation.id, f.admin.deanship.id, 'APPROVE', 'Final decision');
      expect(approved).toMatchObject({
        event: { status: 'CANCELLED', cancellationReason: recommendation.reason },
        request: {
          status: 'APPROVED', organizerDecisionNote: organizerNote, deanshipDecisionNote: 'Final decision',
          deanshipDecisionById: f.admin.deanship.id, deanshipDecisionAt: expect.any(Date),
        },
      });
      const replay = await cancellations.decideCancellation(f.event.id, recommendation.id, f.admin.deanship.id, 'APPROVE', 'Ignore replay note');
      expect(replay).toMatchObject({ request: approved.request, event: approved.event, alreadyDecided: true });
    });

    it('T35 serializes formal request and recommendation forwarding into a single active workflow', async () => {
      const f = await registrationFixture();
      const { request: recommendation } = await recommend(f);
      const race = await Promise.allSettled([
        formal(f), formal(f),
        cancellations.decideRecommendation(f.event.id, recommendation.id, f.admin.account.id, 'FORWARD', 'Forwarded'),
      ]);
      expect(race[0].status).toBe('fulfilled');
      expect(race[1].status).toBe('fulfilled');
      const pending = await prisma.eventCancellationRequest.findMany({ where: { eventId: f.event.id, OR: [
        { kind: 'FORMAL', status: 'REQUESTED' }, { kind: 'RECOMMENDATION', status: 'FORWARDED' },
      ] } });
      expect(pending).toHaveLength(1);
      expect((await formal(f)).request.id).toBe(pending[0].id);
      expect(await readEvent(f.event.id)).toMatchObject({ status: 'PUBLISHED', registrationOpen: true, registrationFrozenAt: null });
    });

    it('T35 forwards a recommendation without cancelling, preserving original decision evidence on retry', async () => {
      const f = await registrationFixture();
      const { request } = await recommend(f);
      const first = await cancellations.decideRecommendation(f.event.id, request.id, f.admin.account.id, 'FORWARD', 'Original note');
      expect(first.request).toMatchObject({
        status: 'FORWARDED', organizerDecisionById: f.admin.account.id,
        organizerDecisionAt: expect.any(Date), organizerDecisionNote: 'Original note',
      });
      expect(await cancellations.decideRecommendation(f.event.id, request.id, f.admin.account.id, 'FORWARD', 'Another note'))
        .toMatchObject({ alreadyDecided: true, request: first.request });
      expect(await readEvent(f.event.id)).toMatchObject({ status: 'PUBLISHED', registrationOpen: true, registrationFrozenAt: null });
    });

    it('T36 cancels live participation and invites once, expires unreceived cash and preserves terminal history', async () => {
      const f = await registrationFixture({ memberFee: '0.00' });
      const student = await createStudent();
      await addActiveMembership(f.club.id, student.student.id);
      const free = await registrationService().register(f.event.id, student.account.id);
      const pending = await createPendingCashAttendee(f.event.id);
      const terminal = await createPendingCashAttendee(f.event.id);
      await withdrawals.cancelRegistration(terminal.registration.id, terminal.student.account.id);
      const terminalBefore = await registrationState(terminal.registration.id);
      const organizer = await prisma.eventRegistration.findFirstOrThrow({
        where: { eventId: f.event.id, accountId: f.admin.account.id, participationType: 'ORGANIZER' },
      });
      const live = [free.id, pending.registration.id, organizer.id];
      await issuedInvitation(f.event.id, free.id);
      await issuedInvitation(f.event.id, organizer.id);
      // Keep the deliberately stale invitation on the pending registration.
      await prisma.eventInvitation.create({ data: {
        eventId: f.event.id, registrationId: pending.registration.id, generation: 1,
        revision: 1, kind: 'QR', tokenDigest: randomUUID(),
      } });
      const request = await formal(f);
      await prisma.event.update({ where: { id: f.event.id }, data: { registrationFrozenAt: await clock() } });
      const start = await clock();
      const result = await cancelEvent(f, '  Safety closure  ');
      const end = await clock();
      expect(result.event).toMatchObject({
        status: 'CANCELLED', registrationOpen: false, registrationFrozenAt: null,
        cancelledByAccountId: f.admin.deanship.id, cancellationReason: 'Safety closure',
      });
      const at = result.event.cancelledAt;
      expect(at).toBeInstanceOf(Date);
      expect(at!.getTime()).toBeGreaterThanOrEqual(start.getTime());
      expect(at!.getTime()).toBeLessThanOrEqual(end.getTime());
      for (const id of live) {
        const row = await registrationState(id);
        expect(row).toMatchObject({ status: 'CANCELLED', endReason: 'EVENT_CANCELLED', cancelledAt: at, refunds: [] });
        expect(row.invitations).toEqual([expect.objectContaining({ revokedAt: at })]);
        expect(row.history.filter(item => item.kind === 'CANCELLED')).toEqual([
          expect.objectContaining({ actorId: f.admin.deanship.id, reason: 'EVENT_CANCELLED', occurredAt: at }),
        ]);
      }
      expect(await registrationState(pending.registration.id)).toMatchObject({
        paymentStatus: 'FAILED', payments: [{ status: 'EXPIRED', confirmedAt: null }],
      });
      expect(await registrationState(terminal.registration.id)).toEqual(terminalBefore);
      expect(await readRequest(request.request.id)).toMatchObject({ status: 'SUPERSEDED' });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      expect(await cancelEvent(f, 'Replay')).toMatchObject({ alreadyCancelled: true, event: result.event });
      await expect(registrationService().register(f.event.id, (await createStudent()).account.id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, pending.payment.id))
        .rejects.toBeInstanceOf(ConflictException);
      await expect(eventOnlinePaymentServices().online.initiateOnlinePayment(pending.student.account.id, pending.registration.id))
        .rejects.toBeInstanceOf(ConflictException);
      await expect(service.submitEvent(f.event.id, f.admin.account.id, 1)).rejects.toBeInstanceOf(ConflictException);
      expect(await readEvent(f.event.id)).toEqual(result.event);
    });

    it.each(['DRAFT', 'REJECTED', 'historical', 'concluded'] as const)('T36 rejects cancellation of %s events', async status => {
      const f = await registrationFixture();
      if (status === 'DRAFT' || status === 'REJECTED') {
        // Draft and rejected fixtures must have no live publication state.
        const fresh = await fixture();
        if (status === 'REJECTED') await prisma.event.update({ where: { id: fresh.event.id }, data: { status } });
        const before = await readEvent(fresh.event.id);
        await expect(cancellations.cancelDirectly(fresh.event.id, fresh.admin.deanship.id, 'Not published'))
          .rejects.toBeInstanceOf(ConflictException);
        expect(await readEvent(fresh.event.id)).toEqual(before);
        return;
      }
      if (status === 'historical') {
        await prisma.event.update({ where: { id: f.event.id }, data: { legacyHistorical: true } });
      } else {
        const ended = new Date((await clock()).getTime() - 1000);
        await prisma.event.update({ where: { id: f.event.id }, data: { startsAt: ended, endsAt: null } });
      }
      const before = await readEvent(f.event.id);
      await expect(cancelEvent(f)).rejects.toBeInstanceOf(ConflictException);
      expect(await readEvent(f.event.id)).toEqual(before);
    });

    it('T36 concurrent Deanship approval and direct cancellation cancel one generation once', async () => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await createStudent();
      const registration = await registrationService().register(f.event.id, attendee.account.id);
      const { request } = await formal(f);
      const operations = await Promise.allSettled([
        cancellations.decideCancellation(f.event.id, request.id, f.admin.deanship.id, 'APPROVE'),
        cancelEvent(f),
      ]);
      expect(operations.some(row => row.status === 'fulfilled')).toBe(true);
      for (const row of operations) {
        if (row.status === 'rejected') expect(row.reason).toBeInstanceOf(ConflictException);
      }
      const event = await readEvent(f.event.id);
      expect(event).toMatchObject({ status: 'CANCELLED', cancelledByAccountId: f.admin.deanship.id });
      const cancelled = await registrationState(registration.id);
      expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelledAt: event.cancelledAt, generation: 1 });
      expect(cancelled.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it.each(['none', 'approved', 'expired'] as const)(
      'T37 creates or reuses exactly one full cash refund with prior withdrawal = %s',
      async stage => {
        const f = await registrationFixture();
        const attendee = await cashAttendee(f);
        const { registration, student, payment } = attendee;
        if (stage !== 'none') {
          const request = await withdrawals.requestWithdrawal(registration.id, student.account.id);
          await withdrawals.decideWithdrawal(f.event.id, request.id, f.admin.account.id, 'APPROVE');
          if (stage === 'expired') {
            await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1000));
            expect(await app.get(EventWithdrawalExpirationService).expireEventWithdrawals(f.event.id)).toBe(1);
          }
        }
        const before = await registrationState(registration.id);
        if (stage !== 'none') expect(before.refunds).toHaveLength(1);
        await cancelEvent(f);
        const after = await registrationState(registration.id);
        expect(after).toMatchObject({
          generation: 1, status: 'CANCELLED', paymentStatus: 'PAID', endReason: 'EVENT_CANCELLED',
          payments: [{
            id: payment.id, status: 'REFUND_REQUIRED', confirmedAt: before.payments[0].confirmedAt,
            confirmedByAccountId: f.admin.account.id, amount: before.payments[0].amount, currency: before.payments[0].currency,
          }],
          refunds: [{
            paymentId: payment.id, registrationId: registration.id, generation: 1, reason: 'EVENT_CANCELLED',
            status: 'REQUIRED', completedAt: null, completedById: null, amount: before.payments[0].amount,
            currency: before.payments[0].currency,
          }],
        });
        if (stage !== 'none') {
          expect(after.refunds[0]).toMatchObject({ id: before.refunds[0].id, idempotencyKey: before.refunds[0].idempotencyKey });
          expect(after.withdrawalRequests[0].status).toBe(stage === 'expired' ? 'EXPIRED' : 'SUPERSEDED');
        }
        expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
        const started = new Date((await clock()).getTime() - 1000);
        await prisma.event.update({ where: { id: f.event.id }, data: { startsAt: started, registrationDeadlineAt: started } });
        const outsider = await registrationFixture();
        await expect(refunds.confirmCashRefund(f.event.id, after.refunds[0].id, outsider.admin.account.id))
          .rejects.toBeInstanceOf(ForbiddenException);
        const paid = await refunds.confirmCashRefund(f.event.id, after.refunds[0].id, f.admin.account.id);
        expect(await refunds.confirmCashRefund(f.event.id, after.refunds[0].id, f.admin.account.id))
          .toMatchObject({ alreadyCompleted: true, completedById: paid.completedById, completedAt: paid.completedAt });
        expect(await registrationState(registration.id)).toMatchObject({
          status: 'CANCELLED', paymentStatus: 'REFUNDED', refunds: [{ status: 'COMPLETED', completedById: f.admin.account.id }],
        });
        expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      },
    );

    it('T37 invalidates pending provider attempts and reconciles late success without recording late failure as revenue', async () => {
      const f = await registrationFixture();
      const late = await onlineAttendee(f, false);
      const failed = await onlineAttendee(f, false);
      const cancelled = await cancelEvent(f);
      for (const attendee of [late, failed]) {
        expect(await registrationState(attendee.registration.id)).toMatchObject({
          status: 'CANCELLED', paymentStatus: 'FAILED', refunds: [],
          payments: [{ status: 'PROCESSING', attempts: [{
            status: 'PROCESSING', eventInvalidatedAt: cancelled.event.cancelledAt, eventInvalidationReason: 'EVENT_CANCELLED',
          }] }],
        });
      }
      const signed = await createEventProviderCallback(late.provider, late.payment.attemptId, 'SUCCEEDED');
      await late.callbacks.processSignedEvent(signed);
      await late.callbacks.processSignedEvent(signed);
      const lateState = await registrationState(late.registration.id);
      expect(lateState).toMatchObject({
        status: 'CANCELLED', generation: 1,
        payments: [{ status: 'REFUND_REQUIRED', confirmedAt: null, attempts: [{ status: 'LATE_SUCCESS_REFUND_REQUIRED' }] }],
        refunds: [{ status: 'REQUIRED', reason: 'EVENT_CANCELLED', generation: 1, paymentId: late.payment.paymentId }],
      });
      const failedCallback = await createEventProviderCallback(failed.provider, failed.payment.attemptId, 'FAILED');
      await failed.callbacks.processSignedEvent(failedCallback);
      expect(await registrationState(failed.registration.id)).toMatchObject({
        status: 'CANCELLED', refunds: [], payments: [{ status: 'FAILED' }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T37 serializes event cancellation with an online capture and preserves exactly one full obligation', async () => {
      const f = await registrationFixture({ capacity: 1 });
      const attendee = await onlineAttendee(f, false);
      await Promise.all([cancelEvent(f), attendee.callbacks.processSignedEvent(attendee.success)]);
      const state = await registrationState(attendee.registration.id);
      expect(state).toMatchObject({
        status: 'CANCELLED', endReason: 'EVENT_CANCELLED', generation: 1,
        payments: [{ status: 'REFUND_REQUIRED' }],
        refunds: [{ paymentId: attendee.payment.paymentId, generation: 1, reason: 'EVENT_CANCELLED',
          status: 'REQUIRED', amount: state.payments[0].amount, currency: state.payments[0].currency }],
      });
      expect(state.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T37 serializes voluntary cash repayment with whole-event cancellation', async () => {
      const f = await registrationFixture();
      const attendee = await cashAttendee(f);
      const request = await withdrawals.requestWithdrawal(attendee.registration.id, attendee.student.account.id);
      await withdrawals.decideWithdrawal(f.event.id, request.id, f.admin.account.id, 'APPROVE');
      const old = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.id } });
      await Promise.all([cancelEvent(f), refunds.confirmCashRefund(f.event.id, old.id, f.admin.account.id)]);
      const state = await registrationState(attendee.registration.id);
      expect(state).toMatchObject({
        status: 'CANCELLED', paymentStatus: 'REFUNDED', refunds: [{ id: old.id, status: 'COMPLETED' }],
        payments: [{ id: attendee.payment.id, status: 'REFUNDED' }],
      });
      expect(state.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('T37 records a cash receipt acknowledged after cancellation without reviving attendance', async () => {
      const f = await registrationFixture();
      const attendee = await createPendingCashAttendee(f.event.id);
      await cancelEvent(f);
      expect(await registrationState(attendee.registration.id)).toMatchObject({
        status: 'CANCELLED', refunds: [], payments: [{ status: 'EXPIRED', confirmedAt: null }],
      });
      const collect = () => eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id, true);
      const [first, second] = await Promise.all([collect(), collect()]);
      const state = await registrationState(attendee.registration.id);
      expect(state).toMatchObject({
        status: 'CANCELLED', endReason: 'EVENT_CANCELLED', paymentStatus: 'FAILED',
        payments: [{ status: 'REFUND_REQUIRED', confirmedAt: expect.any(Date), confirmedByAccountId: f.admin.account.id }],
        refunds: [{ reason: 'EVENT_CANCELLED', status: 'REQUIRED', amount: state.payments[0].amount, generation: 1 }],
      });
      for (const result of [first, second]) expect(result).toMatchObject({ refundRequired: true, refundId: state.refunds[0].id });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it.each(['DRAFT', 'AWAITING_COLLABORATORS', 'PENDING_APPROVAL'] as const)(
      'T38 supersedes the %s material candidate and preserves earlier revision evidence',
      async state => {
        const f = await registrationFixture();
        const attendee = await cashAttendee(f);
        await issuedInvitation(f.event.id, attendee.registration.id);
        const withdrawal = await withdrawals.requestWithdrawal(attendee.registration.id, attendee.student.account.id);
        const historical = await Promise.all(['APPLIED', 'REJECTED'].map((value, index) => prisma.eventRevision.create({
          data: {
            eventId: f.event.id, baseRevision: 1, proposedRevision: index + 2, round: index + 2,
            snapshot: { title: 'Prior revision' }, state: value as 'APPLIED' | 'REJECTED',
            createdById: f.admin.account.id, resolvedAt: new Date(),
          },
        })));
        const revision = await prisma.eventRevision.create({ data: {
          eventId: f.event.id, baseRevision: 1, proposedRevision: 4, round: 4,
          snapshot: { title: 'Candidate revision' }, state, createdById: f.admin.account.id,
        } });
        const approval = await prisma.eventApproval.create({ data: {
          eventId: f.event.id, eventRevisionId: revision.id, revision: 4, round: 4,
          reviewerKey: 'DEANSHIP', reviewerType: 'DEANSHIP', coveredClubIds: [f.club.id],
          proposalSnapshot: { title: 'Candidate revision' },
        } });
        await prisma.event.update({ where: { id: f.event.id }, data: { registrationFrozenAt: await clock() } });
        const result = await cancelEvent(f);
        expect(result.event).toMatchObject({ status: 'CANCELLED', registrationFrozenAt: null, registrationOpen: false });
        expect(await prisma.eventRevision.findUnique({ where: { id: revision.id } })).toMatchObject({
          state: 'SUPERSEDED', resolvedAt: result.event.cancelledAt,
        });
        expect(await prisma.eventApproval.findUnique({ where: { id: approval.id } })).toMatchObject({
          status: 'SUPERSEDED', supersededAt: result.event.cancelledAt,
        });
        for (const row of historical) expect(await prisma.eventRevision.findUnique({ where: { id: row.id } })).toEqual(row);
        expect(await registrationState(attendee.registration.id)).toMatchObject({
          status: 'CANCELLED', refunds: [{ status: 'REQUIRED', reason: 'EVENT_CANCELLED' }],
          withdrawalRequests: [{ id: withdrawal.id, status: 'SUPERSEDED' }],
          invitations: [{ revokedAt: result.event.cancelledAt }],
        });
        await expect(f.approvals.decide(f.event.id, f.admin.deanship.id, {
          expectedRound: 4, expectedRevision: 4,
        }, 'APPROVED')).rejects.toBeInstanceOf(ConflictException);
        expect(await readEvent(f.event.id)).toEqual(result.event);
      },
    );


    function onlineRefunds() {
      return app.get(EventOnlineRefundsService);
    }

    async function recordRefundOutcome(refund: {
      currentOperationId: string | null; providerRefundRef: string | null;
      amount: { toFixed(digits: number): string }; currency: string;
    }, outcome: 'SUCCEEDED' | 'FAILED' | 'UNKNOWN') {
      if (!refund.currentOperationId || !refund.providerRefundRef) throw new Error('Refund was not initiated');
      const signed = app.get(SimulatedPaymentProvider).createSignedRefundEvent({
        operationId: refund.currentOperationId, providerRefundRef: refund.providerRefundRef,
        amount: refund.amount.toFixed(2), currency: refund.currency, outcome, occurredAt: await clock(),
      });
      return app.get(EventRefundProviderEventsService).processSignedEvent(signed);
    }

    it.each(['PROCESSING', 'FAILED'] as const)(
      'T37 reclassifies a voluntary online refund in %s while preserving its operation evidence',
      async stage => {
        const f = await registrationFixture();
        const attendee = await onlineAttendee(f, true);
        const request = await withdrawals.requestWithdrawal(attendee.registration.id, attendee.student.account.id);
        await withdrawals.decideWithdrawal(f.event.id, request.id, f.admin.account.id, 'APPROVE');
        const readRefund = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
        if (stage === 'FAILED') await recordRefundOutcome(await readRefund(), 'FAILED');
        const original = await readRefund();
        expect(original).toMatchObject({
          status: stage, reason: 'VOLUNTARY', currentOperationId: expect.any(String), providerRefundRef: expect.any(String),
        });
        const before = await registrationState(attendee.registration.id);
        await cancelEvent(f);
        const reclassified = await readRefund();
        expect(reclassified).toEqual({ ...original, reason: 'EVENT_CANCELLED', updatedAt: expect.any(Date) });
        expect(await registrationState(attendee.registration.id)).toMatchObject({
          status: 'CANCELLED', paymentStatus: 'PAID', withdrawalRequests: [{ id: request.id, status: 'SUPERSEDED' }],
          payments: [{ status: 'REFUND_REQUIRED', confirmedAt: before.payments[0].confirmedAt }],
        });
        if (stage === 'FAILED') {
          await onlineRefunds().initiateOrRetryRefund(f.event.id, original.id, f.admin.account.id);
          expect((await readRefund()).currentOperationId).not.toBe(original.currentOperationId);
        }
        const initiated = await readRefund();
        await recordRefundOutcome(initiated, 'UNKNOWN');
        expect(await readRefund()).toMatchObject({ status: 'PROCESSING', completedAt: null });
        await recordRefundOutcome(initiated, 'SUCCEEDED');
        const after = await registrationState(attendee.registration.id);
        expect(after).toMatchObject({
          status: 'CANCELLED', endReason: 'EVENT_CANCELLED', paymentStatus: 'REFUNDED',
          refunds: [{ id: original.id, status: 'COMPLETED', completedById: null, providerRefundRef: original.providerRefundRef }],
          payments: [{ status: 'REFUNDED', confirmedAt: before.payments[0].confirmedAt, attempts: [{ status: 'REFUNDED' }] }],
          withdrawalRequests: [{ status: 'SUPERSEDED' }],
        });
        expect(after.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
        expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      },
    );

    it('T37 automatic recovery handles whole-event and late captures alongside a committed voluntary approval', async () => {
      const f = await registrationFixture();
      const captured = await onlineAttendee(f, true);
      const late = await onlineAttendee(f, false);
      await cancelEvent(f);
      await late.callbacks.processSignedEvent(await createEventProviderCallback(late.provider, late.payment.attemptId, 'SUCCEEDED'));
      const continuing = await registrationFixture();
      const voluntary = await onlineAttendee(continuing, true);
      const application = await withdrawals.requestWithdrawal(voluntary.registration.id, voluntary.student.account.id);
      const paymentRow = await prisma.payment.findUniqueOrThrow({ where: { id: voluntary.payment.paymentId } });
      await prisma.payment.update({ where: { id: paymentRow.id }, data: { providerPaymentId: `invalid-${randomUUID()}` } });
      await withdrawals.decideWithdrawal(continuing.event.id, application.id, continuing.admin.account.id, 'APPROVE');
      await prisma.payment.update({ where: { id: paymentRow.id }, data: { providerPaymentId: paymentRow.providerPaymentId } });

      const attendees = [captured, late, voluntary];
      const obligations = await prisma.eventRefund.findMany({
        where: { paymentId: { in: attendees.map(row => row.payment.paymentId) } },
      });
      expect(obligations).toHaveLength(3);
      expect(obligations.map(item => item.reason).sort()).toEqual(['EVENT_CANCELLED', 'EVENT_CANCELLED', 'VOLUNTARY']);
      expect(obligations.every(item => item.status === 'REQUIRED' && item.currentOperationId === null)).toBe(true);
      const modulePrisma = app.get(PrismaService);
      const fetch = modulePrisma.eventRefund.findMany.bind(modulePrisma.eventRefund);
      // Preserve the production query and constrain it to the three new fixtures.
      const query = jest.spyOn(modulePrisma.eventRefund, 'findMany').mockImplementation(args =>
        fetch({ ...args, where: { AND: [args?.where ?? {}, { id: { in: obligations.map(item => item.id) } }] } }),
      );
      try {
        const manual = obligations.find(item => item.paymentId === late.payment.paymentId);
        if (!manual) throw new Error('Missing late-capture obligation');
        await Promise.all([
          onlineRefunds().recoverApprovedRefunds(3),
          onlineRefunds().initiateOrRetryRefund(f.event.id, manual.id, f.admin.account.id),
        ]);
      } finally {
        query.mockRestore();
      }
      for (const attendee of attendees) {
        const state = await registrationState(attendee.registration.id);
        expect(state.refunds).toEqual([expect.objectContaining({
          status: 'PROCESSING', completedAt: null, currentOperationId: expect.any(String),
        })]);
        expect(await prisma.paymentProviderEvent.count({
          where: { paymentAttemptId: attendee.payment.attemptId, outcome: 'REFUND_INITIATED' },
        })).toBe(1);
      }
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      expect(await confirmedAttendeeCount(continuing.event.id)).toBe(1);
    });

    it('T37 preserves completed historical repayment and settles other historical generations independently', async () => {
      const f = await registrationFixture();
      const attendee = await cashAttendee(f);
      const { registration, student, payment } = attendee;
      const request = await withdrawals.requestWithdrawal(registration.id, student.account.id);
      await withdrawals.decideWithdrawal(f.event.id, request.id, f.admin.account.id, 'APPROVE');
      const first = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: payment.id } });
      await refunds.confirmCashRefund(f.event.id, first.id, f.admin.account.id);
      const completed = await prisma.eventRefund.findUniqueOrThrow({ where: { id: first.id } });
      expect(await registrationService().register(f.event.id, student.account.id)).toMatchObject({ id: registration.id, generation: 2 });
      const second = await eventPaymentsService().selectCashPayment(student.account.id, registration.id);
      await withdrawals.cancelRegistration(registration.id, student.account.id);
      expect(await registrationService().register(f.event.id, student.account.id)).toMatchObject({ generation: 3 });
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, second.payment.id, true);
      await cancelEvent(f);
      const before = await registrationState(registration.id);
      expect(before).toMatchObject({ generation: 3, status: 'CANCELLED', paymentStatus: 'FAILED' });
      expect(before.refunds).toEqual(expect.arrayContaining([
        completed,
        expect.objectContaining({ paymentId: second.payment.id, generation: 2, reason: 'EVENT_CANCELLED', status: 'REQUIRED' }),
      ]));
      expect(before.refunds).toHaveLength(2);
      const historical = before.refunds.find(item => item.paymentId === second.payment.id);
      if (!historical) throw new Error('Missing historical refund');
      await refunds.confirmCashRefund(f.event.id, historical.id, f.admin.account.id);
      expect(await registrationState(registration.id)).toMatchObject({ generation: 3, status: 'CANCELLED', paymentStatus: 'FAILED' });
      expect(await prisma.eventRefund.findUniqueOrThrow({ where: { id: completed.id } })).toEqual(completed);
    });


    it('T35 Deanship approves a formal request and preserves the original request and cancellation evidence on retry', async () => {
      const f = await registrationFixture();
      const requested = await formal(f);
      expect(await formal(f)).toMatchObject({ request: requested.request, existingRequest: true });
      const approved = await cancellations.decideCancellation(
        f.event.id, requested.request.id, f.admin.deanship.id, 'APPROVE', 'Verified venue closure',
      );
      expect(approved).toMatchObject({
        request: {
          id: requested.request.id, kind: 'FORMAL', status: 'APPROVED',
          deanshipDecisionNote: 'Verified venue closure', deanshipDecisionById: f.admin.deanship.id,
        },
        event: { status: 'CANCELLED', cancellationReason: requested.request.reason, cancelledByAccountId: f.admin.deanship.id },
      });
      expect(await cancellations.decideCancellation(f.event.id, requested.request.id, f.admin.deanship.id, 'APPROVE', 'Ignored'))
        .toMatchObject({ alreadyDecided: true, request: approved.request, event: approved.event });
    });

    it('T37 rejects self repayment after whole-event cancellation of an organizer with a historical cash capture', async () => {
      const f = await registrationFixture();
      const attendee = await cashAttendee(f);
      await addActiveMembership(f.club.id, attendee.student.student.id);
      const appointment = await prisma.boardAppointment.create({ data: {
        clubId: f.club.id, studentId: attendee.student.student.id, position: 'Board Member',
        startDate: new Date(Date.now() - DAY_MS), endDate: new Date(Date.now() + 60 * DAY_MS),
      } });
      await adminService.assignAdmin(f.club.id, { boardAppointmentId: appointment.id, position: 'SECOND_ADMIN' }, f.admin.deanship.id);
     await convertAttendeeThroughCollaboration(
        f,
        attendee.student.student.id,
      );
      await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
      await cancelEvent(f);
      const before = await registrationState(attendee.registration.id);
      expect(before).toMatchObject({
        generation: 2, participationType: 'ORGANIZER', status: 'CANCELLED',
        refunds: [{ generation: 1, status: 'REQUIRED', reason: 'EVENT_CANCELLED' }],
      });
      await expect(refunds.confirmCashRefund(f.event.id, before.refunds[0].id, attendee.student.account.id))
        .rejects.toMatchObject({ response: expect.objectContaining({ code: 'SELF_CONFIRMATION_FORBIDDEN' }) });
      expect(await registrationState(attendee.registration.id)).toEqual(before);
      await refunds.confirmCashRefund(f.event.id, before.refunds[0].id, f.admin.account.id);
      expect(await registrationState(attendee.registration.id)).toMatchObject({
        generation: 2, status: 'CANCELLED', paymentStatus: 'NOT_REQUIRED', refunds: [{ status: 'COMPLETED' }],
      });
    });

    it('T37 keeps a cancelled generation financially outstanding until all its cash obligations settle', async () => {
      const f = await registrationFixture();
      const attendee = await cashAttendee(f);
      const registration = attendee.registration;
      const previous = await prisma.payment.findUniqueOrThrow({ where: { id: attendee.payment.id } });
      const lateReceipt = await prisma.payment.create({ data: {
        eventRegistrationId: registration.id, eventRegistrationGeneration: 1,
        amount: previous.amount, currency: previous.currency, status: 'EXPIRED', method: 'IN_PERSON', provider: 'MANUAL',
      } });
      await cancelEvent(f);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, lateReceipt.id, true);
      const before = await registrationState(registration.id);
      expect(before.refunds).toHaveLength(2);
      for (const obligation of before.refunds) {
        expect(obligation).toMatchObject({ reason: 'EVENT_CANCELLED', generation: 1, status: 'REQUIRED' });
      }
      await refunds.confirmCashRefund(f.event.id, before.refunds[0].id, f.admin.account.id);
      const partial = await registrationState(registration.id);
      expect(partial).toMatchObject({ generation: 1, status: 'CANCELLED', paymentStatus: 'PAID' });
      expect(partial.payments).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: before.refunds[0].paymentId, status: 'REFUNDED' }),
        expect.objectContaining({ id: before.refunds[1].paymentId, status: 'REFUND_REQUIRED' }),
      ]));
      expect(partial.payments).toHaveLength(2);
      await refunds.confirmCashRefund(f.event.id, before.refunds[1].id, f.admin.account.id);
      const settled = await registrationState(registration.id);
      expect(settled).toMatchObject({ generation: 1, status: 'CANCELLED', paymentStatus: 'REFUNDED' });
      expect(settled.history).toEqual(before.history);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

  });




  describe('Sprint 9H invitations and notifications', () => {
    const profileCases = /sends exceptional notices for paid|excludes invalid payment, late confirmation|capacity revision warnings distinguish attempts/;
    let profile: ReturnType<typeof startEventTestQueryProfile> | undefined;
    let profiledEvent: string | undefined;
    let initialEvents = 0;
    beforeEach(async () => {
      if (process.env.CLUBHUB_PROFILE_9H === '1' && profileCases.test(expect.getState().currentTestName ?? '')) {
        initialEvents = await prisma.event.count();
        profile = startEventTestQueryProfile();
      }
    });
    afterEach(async () => {
      if (profile) {
        const measurements = profile.report();
        profile = undefined;
        const recipients = await prisma.eventNotification.groupBy({
          by: ['recipientAccountId'], where: { eventId: profiledEvent! },
        });
        console.log('SPRINT9H_PROFILE', JSON.stringify({
          ...measurements, initialEvents, recipients: recipients.length,
        }));
      }
    });
    async function profiledFixture() {
      const f = await (profile ? profile.fixture(() => registrationFixture()) : registrationFixture());
      profiledEvent = f.event.id;
      return f;
    }

    let app: INestApplication;
    type Fixture = Awaited<ReturnType<typeof registrationFixture>>;
    const http = () => request(app.getHttpServer());
    const clock = async () => (await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0].now;
    const invitationUrl = (id: string) => `/event-registrations/${id}/invitation`;
    const listUrl = '/students/me/event-invitations';
    const inbox = '/event-notifications/me';
    const stored = (registrationId: string) => prisma.eventInvitation.findMany({
      where: { registrationId }, orderBy: [{ generation: 'asc' }, { issuedAt: 'asc' }],
    });
    const notices = (eventId: string, recipientAccountId: string, kind?: string) =>
      prisma.eventNotification.findMany({ where: { eventId, recipientAccountId, kind }, orderBy: { id: 'asc' } });

    beforeAll(async () => {
      const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = trackTestDatabaseResource(module.createNestApplication({ logger: false }), application => application.close());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();
    });

    afterAll(async () => { await closeTestDatabaseResource(app); });

    async function authorization(id: string, role = 'STUDENT') {
      const token = await new JwtService().signAsync({ sub: id, role, purpose: 'access' }, {
        secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '5m',
      });
      return `Bearer ${token}`;
    }

    async function register(f: Fixture) {
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      return { student, registration, auth: await authorization(student.account.id) };
    }

    async function online(f: Fixture) {
      const attendee = await register(f);
      const services = eventOnlinePaymentServices();
      const payment = await services.online.initiateOnlinePayment(attendee.student.account.id, attendee.registration.id);
      const signed = (outcome: ProviderPaymentOutcome) => createEventProviderCallback(services.provider, payment.attemptId, outcome);
      return { ...attendee, ...services, payment, signed };
    }

    async function confirmedCash(f: Fixture) {
      const attendee = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id);
      return { ...attendee, auth: await authorization(attendee.student.account.id) };
    }

    // These revision cases start with captured cash. Payment selection and
    // confirmation have their own end-to-end coverage in this suite.
    async function seedCapturedCash(f: Fixture, count: number) {
      const seed = () => prisma.$transaction(async tx => {
        await lockEventWithClubs(tx, f.event.id);
        const event = await tx.event.findUniqueOrThrow({ where: { id: f.event.id } });
        const confirmedAt = await eventClock.getEventTransactionTime(tx);
        const participants = Array.from({ length: count }, () => {
          const id = randomUUID();
          return {
            registrationId: randomUUID(), paymentId: randomUUID(),
            studentId: randomUUID(), accountId: randomUUID(),
            universityId: 'QR' + id.slice(0, 12), email: id + '@example.com',
          };
        });
        await tx.universityStudent.createMany({ data: participants.map(row => ({
          id: row.studentId, universityId: row.universityId, email: row.email,
          fullName: 'Confirmed participant', majorId: f.admin.major.id,
        })) });
        await tx.account.createMany({ data: participants.map(row => ({
          id: row.accountId, email: row.email, universityStudentId: row.studentId,
          role: 'STUDENT', passwordHash: 'integration-test-only',
        })) });
        await tx.eventRegistration.createMany({ data: participants.map(row => ({
          id: row.registrationId, eventId: event.id, accountId: row.accountId,
          status: 'CONFIRMED', paymentStatus: 'PAID', quotedTier: 'NON_MEMBER',
          amountDue: event.nonMemberFee, currency: event.currency, confirmedAt,
          registeredRevision: event.revision, paymentDeadlineAt: event.registrationDeadlineAt,
        })) });
        await tx.payment.createMany({ data: participants.map(row => ({
          id: row.paymentId, eventRegistrationId: row.registrationId, eventRegistrationGeneration: 1,
          method: 'IN_PERSON', provider: 'MANUAL', status: 'CONFIRMED', amount: event.nonMemberFee,
          currency: event.currency, confirmedAt, confirmedByAccountId: f.admin.account.id,
        })) });
        await reconcileEventInvitations(tx, event.id, confirmedAt);
        return participants.map(row => ({
          student: { account: { id: row.accountId } },
          registration: { id: row.registrationId }, payment: { id: row.paymentId },
        }));
      });
      return profile ? profile.fixture(seed) : seed();
    }

    const cancel = (f: Fixture) => app.get(EventCancellationService).cancelDirectly(
      f.event.id, f.admin.deanship.id, 'Sprint 9H verification',
    );

    it.each(['free', 'cash', 'online'] as const)('T52 issues one protected QR invitation for an in-person certificate attendee paid by %s', async mode => {
      const f = await registrationFixture({ isFree: mode === 'free' });
      const capturedOnline = async () => {
        const pending = await online(f);
        expect(await stored(pending.registration.id)).toHaveLength(0);
        const success = await pending.signed('SUCCEEDED');
        await pending.callbacks.processSignedEvent(success);
        await pending.callbacks.processSignedEvent(success);
        return pending;
      };
      const attendee = mode === 'free' ? await register(f) : mode === 'cash' ? await confirmedCash(f) : await capturedOnline();
      const id = attendee.registration.id;
      const detail = await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(200)
        .expect('Cache-Control', 'private, no-store').expect('Pragma', 'no-cache').expect('Referrer-Policy', 'no-referrer');
      expect(detail.body.kind).toBe('QR');
      expect(detail.body.meetingLink).toBeNull();
      const token = (detail.body.qrPayload as string).split(':').at(-1)!;
      expect(/^clubhub:invitation:v1:[A-Za-z0-9_-]{43}$/.test(detail.body.qrPayload)).toBe(true);
      expect(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(detail.body.shortCode)).toBe(true);
      const rows = await stored(id);
      expect(rows).toHaveLength(1);
      const [row] = rows;
      expect(row.revokedAt).toBeNull();
      expect(row.opaqueToken !== token && row.shortCode !== detail.body.shortCode).toBe(true);
      expect(row.tokenDigest === digestEventInvitationToken(token)).toBe(true);
      expect(row.shortCode === digestEventInvitationShortCode(f.event.id, detail.body.shortCode)).toBe(true);
      const replay = await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(200);
      expect(replay.body.qrPayload === detail.body.qrPayload && replay.body.shortCode === detail.body.shortCode).toBe(true);
      expect(await stored(id)).toHaveLength(1);
      const kind = mode === 'free' ? 'REGISTRATION_CONFIRMED' : mode === 'cash' ? 'CASH_PAYMENT_CONFIRMED' : 'ONLINE_PAYMENT_CONFIRMED';
      expect(await notices(f.event.id, attendee.student.account.id, kind)).toHaveLength(1);
      if (mode === 'cash') expect(await notices(f.event.id, attendee.student.account.id, 'CASH_PAYMENT_SELECTED')).toHaveLength(1);
    });

    it('T52 gives distinct credentials to the organizer and attendee and keeps invitation reads private', async () => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await register(f);
      const organizer = await prisma.eventRegistration.findUniqueOrThrow({
        where: { eventId_accountId: { eventId: f.event.id, accountId: f.admin.account.id } },
      });
      const organizerToken = await authorization(f.admin.account.id);
      const a = await http().get(invitationUrl(attendee.registration.id)).set('Authorization', attendee.auth).expect(200);
      const b = await http().get(invitationUrl(organizer.id)).set('Authorization', organizerToken).expect(200);
      expect(organizer.participationType).toBe('ORGANIZER');
      expect(a.body.qrPayload !== b.body.qrPayload && a.body.shortCode !== b.body.shortCode).toBe(true);
      await http().get(invitationUrl(attendee.registration.id)).expect(401);
      await http().get(listUrl).expect(401);
      await http().get(invitationUrl(attendee.registration.id)).set('Authorization', organizerToken).expect(404);
      await http().get(listUrl).set('Authorization', await authorization(f.admin.deanship.id, 'DEANSHIP')).expect(403);
      await http().get(invitationUrl('invalid')).set('Authorization', attendee.auth).expect(400);
      const list = await http().get(listUrl).set('Authorization', attendee.auth).expect(200).expect('Cache-Control', 'private, no-store');
      expect(list.body).toMatchObject({ total: 1, items: [{ registrationId: attendee.registration.id, kind: 'QR', ready: true }] });
      expect(/qrPayload|opaqueToken|shortCode|meetingLink|tokenDigest/.test(JSON.stringify(list.body))).toBe(false);
      await prisma.account.update({ where: { id: attendee.student.account.id }, data: { status: 'DISABLED' } });
      await http().get(listUrl).set('Authorization', attendee.auth).expect(401);
    });

    it('T52 preserves an issued QR credential across key rotation and keeps it private', async () => {
      const previous = process.env.EVENT_INVITATION_KEYRING;
      const old = { id: 'rotation-old', secret: randomUUID() };
      const next = { id: 'rotation-next', secret: randomUUID() };
      const configure = (activeKeyId: string, keys: typeof old[]) => {
        process.env.EVENT_INVITATION_KEYRING = JSON.stringify({ activeKeyId, keys });
      };
      try {
        configure(old.id, [old]);
        const f = await registrationFixture({ isFree: true });
        const owner = await register(f);
        const url = invitationUrl(owner.registration.id);
        const issued = (await stored(owner.registration.id))[0];
        expect(issued.opaqueToken).toMatch(/^v2\.rotation-old\./);
        const original = await http().get(url).set('Authorization', owner.auth).expect(200);

        configure(next.id, [old, next]);
        const other = await register(f);
        const otherRows = await stored(other.registration.id);
        expect(otherRows[0].opaqueToken).toMatch(/^v2\.rotation-next\./);
        const retained = await http().get(url).set('Authorization', owner.auth).expect(200);
        expect(retained.body).toEqual(original.body);
        expect(await stored(owner.registration.id)).toEqual([issued]);
        await http().get(url).set('Authorization', other.auth).expect(404);

        configure(next.id, [next]);
        const retired = await http().get(url).set('Authorization', owner.auth).expect(503);
        expect(retired.body.message).toBe('Invitation credentials are unavailable.');
        expect(await stored(owner.registration.id)).toEqual([issued]);
      } finally {
        if (previous === undefined) delete process.env.EVENT_INVITATION_KEYRING;
        else process.env.EVENT_INVITATION_KEYRING = previous;
      }
    });

    it.each(['tampered envelope', 'another registration'] as const)('T52 errors safely for %s without exposing credentials', async mode => {
      const f = await registrationFixture({ isFree: true });
      const first = await register(f);
      const [one] = await stored(first.registration.id);
      const second = await register(f);
      const [two] = await stored(second.registration.id);
      const raw = one.opaqueToken!;
      const tampered = raw.slice(0, -2) + (raw.at(-2) === 'A' ? 'B' : 'A') + raw.at(-1);
      await prisma.eventInvitation.update({ where: { id: one.id }, data: {
        opaqueToken: mode === 'tampered envelope' ? tampered : two.opaqueToken,
      } });
      const result = await http().get(invitationUrl(first.registration.id)).set('Authorization', first.auth).expect(503);
      expect(result.body.message).toBe('Invitation credentials are unavailable.');
      expect(JSON.stringify(result.body).includes(raw)).toBe(false);
      await http().get(invitationUrl(second.registration.id)).set('Authorization', second.auth).expect(200);
    });

    it('T53 online links are private, have no QR credentials, and update notices never contain the URL', async () => {
      const f = await registrationFixture({ isFree: true });
      const eventId = f.event.id;
      await prisma.event.update({ where: { id: eventId }, data: { deliveryMode: 'ONLINE', location: 'Online', meetingLink: null } });
      const attendee = await register(f);
      const organizer = await prisma.eventRegistration.findUniqueOrThrow({
        where: { eventId_accountId: { eventId, accountId: f.admin.account.id } },
      });
      const path = invitationUrl(attendee.registration.id);
      const read = () => http().get(path).set('Authorization', attendee.auth).expect(200);
      const empty = await read();
      expect(empty.body).toMatchObject({ kind: 'ONLINE', ready: false, meetingLink: null, qrPayload: null, shortCode: null });
      const link = 'https://example.test/clubhub-private-9h-room';
      const edit = async (meetingLink: string | null) => {
        const current = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
        await http().patch(`/events/${eventId}/meeting-link`).set('Authorization', await authorization(f.admin.account.id))
          .send({ expectedRevision: current.revision, expectedUpdatedAt: current.updatedAt.toISOString(), meetingLink }).expect(200);
      };
      await edit(link);
      expect((await read()).body.meetingLink === link).toBe(true);
      const organizerDetail = await http().get(invitationUrl(organizer.id)).set('Authorization', await authorization(f.admin.account.id)).expect(200);
      expect(organizerDetail.body.kind).toBe('ONLINE');
      const [row] = await stored(attendee.registration.id);
      expect(row).toMatchObject({ kind: 'ONLINE', opaqueToken: null, shortCode: null, tokenDigest: null });
      await edit(link);
     const available = await notices(
  eventId,
  attendee.student.account.id,
  'MEETING_LINK_AVAILABLE',
);

expect(available).toHaveLength(1);

expect(
  await notices(
    eventId,
    attendee.student.account.id,
    'MEETING_LINK_UPDATED',
  ),
).toHaveLength(0);
      const list = await http().get(listUrl).set('Authorization', attendee.auth).expect(200);
      expect(JSON.stringify(list.body).includes(link)).toBe(false);
      const publicEvent = await http().get(`/events/${eventId}`).expect(200);
      expect(JSON.stringify(publicEvent.body).includes(link)).toBe(false);
      await edit(null);
      expect((await read()).body.ready).toBe(false);
     const transitions = await notices(
  eventId,
  attendee.student.account.id,
  'MEETING_LINK_UPDATED',
);

expect(transitions).toHaveLength(1);

const availabilityNotices = await notices(
  eventId,
  attendee.student.account.id,
  'MEETING_LINK_AVAILABLE',
);

expect(availabilityNotices).toHaveLength(1);

expect(
  JSON.stringify([
    ...availabilityNotices,
    ...transitions,
  ]).includes(link),
).toBe(false);
    });

    it.each(['noncertificate', 'legacy', 'unpublished'] as const)('T54 denies invitations for a confirmed row when the approved event is %s', async mode => {
      const f = await registrationFixture({ isFree: true });
      await prisma.event.update({ where: { id: f.event.id }, data: { issuesCertificate: false } });
      const attendee = await register(f);
      if (mode !== 'noncertificate') {
        await prisma.event.update({ where: { id: f.event.id }, data: mode === 'legacy'
          ? { legacyHistorical: true } : { status: 'DRAFT' } });
      }
      expect(await stored(attendee.registration.id)).toHaveLength(0);
      await http().get(invitationUrl(attendee.registration.id)).set('Authorization', attendee.auth).expect(404);
      expect((await http().get(listUrl).set('Authorization', attendee.auth).expect(200)).body.items).toEqual([]);
    });

    it('T54 informational events provide neither registration nor invitation access', async () => {
      const f = await registrationFixture({ isFree: true, registrationOpen: false });
      const student = await createStudent();
      await expect(registrationService().register(f.event.id, student.account.id)).rejects.toBeInstanceOf(ConflictException);
      expect((await http().get(listUrl).set('Authorization', await authorization(student.account.id)).expect(200)).body.items).toEqual([]);
    });

    it('T55 pending and failed payments grant no credentials, and expiration persists one notice', async () => {
      const f = await registrationFixture();
      const attendee = await online(f);
      const path = invitationUrl(attendee.registration.id);
      await http().get(path).set('Authorization', attendee.auth).expect(404);
      const failed = await attendee.signed('FAILED');
      await attendee.callbacks.processSignedEvent(failed);
      await attendee.callbacks.processSignedEvent(failed);
      await http().get(path).set('Authorization', attendee.auth).expect(404);
      const recipient = attendee.student.account.id;
      for (const kind of ['REGISTRATION_PAYMENT_REQUIRED', 'ONLINE_PAYMENT_PROCESSING', 'ONLINE_PAYMENT_FAILED']) {
        expect(await notices(f.event.id, recipient, kind)).toHaveLength(1);
      }
      await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1_000));
      const expiration = app.get(EventPaymentExpirationService);
      expect(await expiration.expireRegistration(attendee.registration.id)).toBe(true);
      expect(await expiration.expireRegistration(attendee.registration.id)).toBe(false);
    expect(await notices(f.event.id, recipient, 'PAYMENT_DEADLINE_EXPIRED')).toHaveLength(1);
      expect(await notices(f.event.id, recipient, 'REGISTRATION_EXPIRED')).toHaveLength(0);
      expect(await stored(attendee.registration.id)).toHaveLength(0);
      await http().get(path).set('Authorization', attendee.auth).expect(404);
    });

    it.each(['list', 'detail'] as const)('T55 discovers and initializes a pre-existing eligible registration through %s', async entry => {
      const f = await registrationFixture({ isFree: true });
      await prisma.event.update({ where: { id: f.event.id }, data: { issuesCertificate: false } });
      const attendee = await register(f);
      await prisma.event.update({ where: { id: f.event.id }, data: { issuesCertificate: true } });
      expect(await stored(attendee.registration.id)).toHaveLength(0);
      if (entry === 'list') {
        const listing = await http().get(listUrl).set('Authorization', attendee.auth).expect(200);
        expect(listing.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ registrationId: attendee.registration.id, kind: 'QR' })]));
      } else {
        await http().get(invitationUrl(attendee.registration.id)).set('Authorization', attendee.auth).expect(200);
        expect((await stored(attendee.registration.id)).filter(row => row.revokedAt === null)).toHaveLength(1);
      }
    });
    it('T55 concurrent list and detail repair preserve one private credential across repeated reads', async () => {
      const f = await registrationFixture({ isFree: true });
      await prisma.event.update({ where: { id: f.event.id }, data: { issuesCertificate: false } });
      const attendee = await register(f);
      const other = await authorization((await createStudent()).account.id);
      await prisma.event.update({ where: { id: f.event.id }, data: { issuesCertificate: true } });
      const detailPath = invitationUrl(attendee.registration.id);
      await http().get(detailPath).set('Authorization', other).expect(404);
      expect(await stored(attendee.registration.id)).toHaveLength(0);

      const list = () => http().get(listUrl).set('Authorization', attendee.auth).expect(200);
      const detail = () => http().get(detailPath).set('Authorization', attendee.auth).expect(200);
      const [first, second] = await Promise.all([list(), list(), detail()]);
      const [issued] = await stored(attendee.registration.id);
      expect(issued).toBeDefined();
      expect(issued.revokedAt).toBeNull();
      for (const response of [first, second, await list()]) {
        const summary = response.body.items.find((item: { registrationId: string }) => item.registrationId === attendee.registration.id);
        expect(summary).toMatchObject({ invitationId: issued.id, kind: 'QR' });
        expect(summary).not.toHaveProperty('qrToken');
        expect(summary).not.toHaveProperty('shortCode');
        expect(summary.event).not.toHaveProperty('meetingLink');
      }
      await detail();
      expect(await stored(attendee.registration.id)).toEqual([issued]);
    });

    async function propose(f: Fixture, overrides: { capacity?: number; issuesCertificate?: boolean; deliveryMode?: 'ONLINE' | 'IN_PERSON'; collaboratingClubIds?: string[] } = {}) {
      const current = await prisma.event.findUniqueOrThrow({ where: { id: f.event.id } });
      return app.get(EventRevisionsService).createDraft(f.event.id, f.admin.account.id, {
        baseRevision: current.revision, startsAt: current.startsAt!.toISOString(),
        endsAt: current.endsAt?.toISOString() ?? null, registrationDeadlineAt: current.registrationDeadlineAt!.toISOString(),
        deliveryMode: current.deliveryMode!, location: overrides.deliveryMode === 'ONLINE' ? 'Online platform' : 'Revised room',
        capacity: current.capacity, issuesCertificate: current.issuesCertificate, collaboratingClubIds: [], ...overrides,
      });
    }

    async function submit(f: Fixture, id: string) {
      return app.get(EventRevisionsService).submitRevision(f.event.id, id, f.admin.account.id);
    }

    async function apply(f: Fixture, id: string) {
      const revisions = app.get(EventRevisionsService);
      await revisions.decideRevision(f.event.id, id, f.reviewer.account.id, 'APPROVE');
      await revisions.decideRevision(f.event.id, id, f.admin.deanship.id, 'APPROVE');
    }

    it.each(['preserved', 'online', 'no certificate'] as const)('T55 safely reconciles invitation credentials when revision eligibility is %s', async mode => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await register(f);
      const id = attendee.registration.id;
      const [before] = await stored(id);
      const previous = await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(200);
      const candidate = await propose(f, mode === 'online' ? { deliveryMode: 'ONLINE' }
        : mode === 'no certificate' ? { issuesCertificate: false } : {});
      await submit(f, candidate.id);
      await apply(f, candidate.id);
      const after = await stored(id);
      if (mode === 'preserved') {
        expect(after).toHaveLength(1);
        expect(after[0]).toMatchObject({ id: before.id, revision: candidate.proposedRevision, revokedAt: null });
        const current = await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(200);
        expect(current.body.qrPayload === previous.body.qrPayload && current.body.shortCode === previous.body.shortCode).toBe(true);
      } else {
        expect(after.find(row => row.id === before.id)?.revokedAt).toBeInstanceOf(Date);
        if (mode === 'online') {
          expect(after.filter(row => !row.revokedAt)).toEqual([expect.objectContaining({
            revision: candidate.proposedRevision, kind: 'ONLINE', opaqueToken: null, shortCode: null,
          })]);
          const current = await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(200);
          expect(current.body).toMatchObject({ kind: 'ONLINE', qrPayload: null, shortCode: null });
        } else {
          expect(after.filter(row => !row.revokedAt)).toHaveLength(0);
          await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(404);
        }
      }
      const accountId = attendee.student.account.id;
      for (const kind of ['MATERIAL_REVISION_SUBMITTED', 'MATERIAL_REVISION_APPLIED', 'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE']) {
        expect(await notices(f.event.id, accountId, kind)).toHaveLength(1);
      }
      expect(await notices(f.event.id, f.admin.account.id, 'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE')).toHaveLength(0);
      expect(await notices(f.event.id, f.admin.deanship.id, 'MATERIAL_REVISION_APPROVAL_REQUESTED')).toHaveLength(1);
      expect(await notices(f.event.id, f.reviewer.account.id, 'MATERIAL_REVISION_APPROVAL_REQUESTED')).toHaveLength(1);
    });

    it('T55 free cancellation and re-registration isolate invitations from historical generation revocation', async () => {
      const f = await registrationFixture({ isFree: true });
      const first = await register(f);
      const id = first.registration.id;
      const account = first.student.account.id;
      const withdrawals = app.get(EventWithdrawalsService);
      const initial = await http().get(invitationUrl(id)).set('Authorization', first.auth).expect(200);
      await withdrawals.cancelRegistration(id, account);
      await http().get(invitationUrl(id)).set('Authorization', first.auth).expect(404);
      const next = await registrationService().register(f.event.id, account);
      expect(next).toMatchObject({ id, generation: 2 });
      const newest = await http().get(invitationUrl(id)).set('Authorization', first.auth).expect(200);
      expect(initial.body.qrPayload !== newest.body.qrPayload).toBe(true);
      await prisma.$transaction(async tx => {
        await revokeRegistrationInvitations(tx, id, await clock(), 1);
      });
      const rows = await stored(id);
      expect(rows.map(row => [row.generation, row.revokedAt !== null])).toEqual([[1, true], [2, false]]);
      const replay = await http().get(invitationUrl(id)).set('Authorization', first.auth).expect(200);
      expect(replay.body.qrPayload === newest.body.qrPayload).toBe(true);
      expect(await notices(f.event.id, account, 'REGISTRATION_CONFIRMED')).toHaveLength(2);
     expect(
  await notices(
    f.event.id,
    account,
    'WITHDRAWAL_COMPLETED',
  ),
).toHaveLength(1);

expect(
  await notices(
    f.event.id,
    account,
    'REGISTRATION_CANCELLED',
  ),
).toHaveLength(0);
    });

    it('T55 whole-event cancellation revokes invitations and notifies cash obligations and distinct recipients once', async () => {
      const f = await registrationFixture();
      const attendee = await confirmedCash(f);
      const unrelated = await createStudent();
      await cancel(f);
      await cancel(f);
      const eventId = f.event.id;
      const id = attendee.registration.id;
      expect((await stored(id)).every(row => row.revokedAt !== null)).toBe(true);
      await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(404);
      for (const account of [attendee.student.account.id, f.admin.account.id, f.reviewer.account.id]) {
        expect(await notices(eventId, account, 'EVENT_CANCELLED')).toHaveLength(1);
      }
      for (const account of [attendee.student.account.id, f.admin.account.id]) {
        expect(await notices(eventId, account, 'CASH_REFUND_DUE')).toHaveLength(1);
      }
      expect(await notices(eventId, unrelated.account.id)).toEqual([]);
    });

    it('T57 inbox validates filters, preserves stable ordering and read time on replay of a real callback', async () => {
      const f = await registrationFixture();
      const attendee = await online(f);
      const recipient = attendee.student.account.id;
      const auth = attendee.auth;
      const success = await attendee.signed('SUCCEEDED');
      await attendee.callbacks.processSignedEvent(success);
      const [notice] = await notices(f.event.id, recipient, 'ONLINE_PAYMENT_CONFIRMED');
      expect(notice.targetReference).toBe(`event-registration:${attendee.registration.id}`);
      const route = `/event-notifications/${notice.id}/read`;
      await http().get(inbox).expect(401);
      await http().patch(route).send({}).expect(401);
      for (const query of [{ page: '0' }, { limit: '101' }, { state: 'BOGUS' }, { unsupported: '1' }]) {
        await http().get(inbox).set('Authorization', auth).query(query).expect(400);
      }
      await http().patch('/event-notifications/bad/read').set('Authorization', auth).send({}).expect(400);
      await http().patch(`/event-notifications/${randomUUID()}/read`).set('Authorization', auth).send({}).expect(404);
      await http().patch(route).set('Authorization', auth).send({ readAt: '2025-01-01' }).expect(400);
      const stranger = await createStudent();
      const strangerToken = await authorization(stranger.account.id);
      await http().patch(route).set('Authorization', strangerToken).send({}).expect(404);
      expect((await http().get(inbox).set('Authorization', strangerToken).expect(200)).body)
        .toMatchObject({ items: [], total: 0, unreadCount: 0 });

      const expected = await prisma.eventNotification.findMany({
        where: { recipientAccountId: recipient }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
      const pages = await Promise.all([1, 2].map(page => http().get(inbox).set('Authorization', auth)
        .query({ state: 'ALL', page, limit: 1 }).expect('Cache-Control', 'private, no-store').expect(200)));
      expect(pages.map(result => result.body.items[0].id)).toEqual(expected.slice(0, 2).map(row => row.id));
      expect(pages[0].body).toMatchObject({ total: expected.length, unreadCount: expected.length, limit: 1 });
      const first = await http().patch(route).set('Authorization', auth).send({}).expect(200).expect('Cache-Control', 'private, no-store');
      expect(first.body).toMatchObject({ alreadyRead: false, readAt: expect.any(String) });
      await attendee.callbacks.processSignedEvent(success);
      const repeated = await http().patch(route).set('Authorization', auth).send({}).expect(200);
      expect(repeated.body).toMatchObject({ alreadyRead: true, readAt: first.body.readAt });
      expect(await notices(f.event.id, recipient, 'ONLINE_PAYMENT_CONFIRMED')).toHaveLength(1);
      const reads = await http().get(inbox).set('Authorization', auth).query({ state: 'READ' }).expect(200);
      expect(reads.body).toMatchObject({ total: 1, unreadCount: expected.length - 1, items: [{ id: notice.id }] });
      const unread = await http().get(inbox).set('Authorization', auth).query({ state: 'UNREAD' }).expect(200);
      expect(unread.body.total).toBe(expected.length - 1);
      expect(/qrPayload|opaqueToken|shortCode|meetingLink|providerRefundRef|dedupKey/.test(JSON.stringify(unread.body))).toBe(false);
      await prisma.account.update({ where: { id: recipient }, data: { status: 'DISABLED' } });
      await http().get(inbox).set('Authorization', auth).expect(401);
    });

    it.each(['free', 'cash', 'online', 'revision'] as const)(
      'T57 the %s capacity transition notifies only pending attendees without mutating their registrations',
      async mode => {
        const f = await registrationFixture({ capacity: mode === 'revision' ? 2 : 1, memberFee: '0.00' });
        const attempted = await online(f);
        const pendingCash = await createPendingCashAttendee(f.event.id);
        const unselected = await register(f);
        const winner = await createStudent();
        if (mode === 'free') {
          await addActiveMembership(f.club.id, winner.student.id);
          await registrationService().register(f.event.id, winner.account.id);
        } else if (mode === 'online') {
          const paid = await online(f);
          await paid.callbacks.processSignedEvent(await paid.signed('SUCCEEDED'));
        } else {
          await confirmedCash(f);
          if (mode === 'revision') {
            const candidate = await propose(f, { capacity: 1 });
            await submit(f, candidate.id);
            await apply(f, candidate.id);
          }
        }
        const eventId = f.event.id;
        expect(await prisma.paymentAttempt.findUnique({ where: { id: attempted.payment.attemptId } }))
          .toMatchObject({ eventInvalidationReason: 'CAPACITY_FILLED' });
        for (const attendee of [attempted, pendingCash, unselected]) {
          expect(await notices(eventId, attendee.student.account.id, 'PAYMENT_CAPACITY_INVALIDATED')).toHaveLength(1);
          expect(await prisma.eventRegistration.findUnique({ where: { id: attendee.registration.id } }))
            .toMatchObject({ status: 'PENDING_PAYMENT' });
        }
        expect(await notices(eventId, f.admin.account.id, 'PAYMENT_CAPACITY_INVALIDATED')).toHaveLength(0);
        expect(await prisma.eventRefund.count({ where: { registration: { eventId } } })).toBe(0);
      },
    );

    it('T57 reopening and refilling sends a new warning to the same still-pending quote', async () => {
      const f = await registrationFixture({ capacity: 1, memberFee: '0.00' });
      const pending = await register(f);
      const fill = async () => {
        const student = await createStudent();
        await addActiveMembership(f.club.id, student.student.id);
        const registration = await registrationService().register(f.event.id, student.account.id);
        return { registration, student };
      };
      const first = await fill();
      await app.get(EventWithdrawalsService).cancelRegistration(first.registration.id, first.student.account.id);
      await fill();
      const warnings = await notices(f.event.id, pending.student.account.id, 'PAYMENT_CAPACITY_INVALIDATED');
      expect(warnings).toHaveLength(2);
    });

    it.each(['declined', 'requested expired', 'approved expired', 'cash settled'] as const)(
      'T55/T57 voluntary withdrawal %s keeps invitation and notification evidence consistent',
      async mode => {
        const f = await registrationFixture();
        const attendee = await confirmedCash(f);
        const account = attendee.student.account.id;
        const id = attendee.registration.id;
        const withdrawals = app.get(EventWithdrawalsService);
        const requested = await withdrawals.requestWithdrawal(id, account);
        expect(await notices(f.event.id, account, 'WITHDRAWAL_REQUESTED')).toHaveLength(0);
        expect(await notices(f.event.id, f.admin.account.id, 'WITHDRAWAL_REQUESTED')).toHaveLength(1);
        if (mode === 'declined') {
          await withdrawals.decideWithdrawal(f.event.id, requested.id, f.admin.account.id, 'DECLINE', 'Declined');
          expect(await notices(f.event.id, account, 'WITHDRAWAL_DECLINED')).toHaveLength(1);
        }
        if (mode === 'approved expired' || mode === 'cash settled') {
          await withdrawals.decideWithdrawal(f.event.id, requested.id, f.admin.account.id, 'APPROVE');
          expect(await notices(f.event.id, account, 'WITHDRAWAL_APPROVED')).toHaveLength(1);
          for (const recipient of [account, f.admin.account.id]) {
            const records = await notices(f.event.id, recipient, 'CASH_REFUND_DUE');
            expect(records).toHaveLength(1);
            expect(records[0].body).not.toMatch(/refund (?:has been|was) completed/i);
          }
        }
        if (mode.endsWith('expired')) {
          await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1_000));
          const expiration = app.get(EventWithdrawalExpirationService);
          expect(await expiration.expireEventWithdrawals(f.event.id)).toBe(1);
          expect(await expiration.expireEventWithdrawals(f.event.id)).toBe(0);
          const [notice] = await notices(f.event.id, account, 'WITHDRAWAL_EXPIRED');
          expect(notice.targetReference).toBe(`event-withdrawal:${requested.id}`);
          expect(await notices(f.event.id, account, 'WITHDRAWAL_EXPIRED')).toHaveLength(1);
          expect(await prisma.eventWithdrawalRequest.findUnique({ where: { id: requested.id } })).toMatchObject({ status: 'EXPIRED' });
          if (mode === 'approved expired') expect(await prisma.eventRefund.findUnique({ where: { paymentId: attendee.payment.id } }))
            .toMatchObject({ status: 'EXPIRED' });
        }
        if (mode === 'cash settled') {
          const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.id } });
          const refunds = app.get(EventRefundsService);
          await refunds.confirmCashRefund(f.event.id, refund.id, f.admin.account.id);
          await refunds.confirmCashRefund(f.event.id, refund.id, f.admin.account.id);
          expect(await notices(f.event.id, account, 'CASH_REFUND_COMPLETED')).toHaveLength(1);
          await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(404);
        } else {
          expect(await prisma.eventRegistration.findUnique({ where: { id } })).toMatchObject({ status: 'CONFIRMED' });
          expect(await prisma.payment.findUnique({ where: { id: attendee.payment.id } })).toMatchObject({ status: 'CONFIRMED' });
          const [invitation] = await stored(id);
          expect(invitation.revokedAt).toBeNull();
          await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(200);
        }
      },
    );

    it('T57 late capture after capacity loss retains a refund obligation and reports online refund progress once', async () => {
      const f = await registrationFixture({ capacity: 1 });
      const attendee = await online(f);
      await confirmedCash(f);
      const success = await attendee.signed('SUCCEEDED');
      await attendee.callbacks.processSignedEvent(success);
      await attendee.callbacks.processSignedEvent(success);
      const account = attendee.student.account.id;
      const read = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      const due = await read();
      expect(due).toMatchObject({ status: 'REQUIRED', reason: 'CAPACITY' });
      expect(await notices(f.event.id, account, 'PAYMENT_REFUND_REQUIRED')).toHaveLength(1);
      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(f.event.id, due.id, f.admin.account.id);
      const provider = app.get(SimulatedPaymentProvider);
      const callbacks = app.get(EventRefundProviderEventsService);
      const sign = async (outcome: 'FAILED' | 'SUCCEEDED') => {
        const current = await read();
        return provider.createSignedRefundEvent({
          operationId: current.currentOperationId!, providerRefundRef: current.providerRefundRef!,
          outcome, amount: current.amount.toFixed(2), currency: current.currency, occurredAt: await clock(),
        });
      };
      expect(await notices(f.event.id, account, 'ONLINE_REFUND_PROCESSING')).toHaveLength(1);
      const failed = await sign('FAILED');
      await callbacks.processSignedEvent(failed);
      await callbacks.processSignedEvent(failed);
      expect(await notices(f.event.id, account, 'ONLINE_REFUND_FAILED')).toHaveLength(1);
      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(f.event.id, due.id, f.admin.account.id);
      const settled = await sign('SUCCEEDED');
      await callbacks.processSignedEvent(settled);
      await callbacks.processSignedEvent(settled);
      expect(await read()).toMatchObject({ status: 'COMPLETED' });
      expect(await notices(f.event.id, account, 'ONLINE_REFUND_PROCESSING')).toHaveLength(2);
      expect(await notices(f.event.id, account, 'ONLINE_REFUND_COMPLETED')).toHaveLength(1);
      expect(await stored(attendee.registration.id)).toHaveLength(0);
    });

    it('T57 cancellation recommendation and Deanship decisions target only their workflow recipients', async () => {
      const f = await registrationFixture({ isFree: true });
      const service = app.get(EventCancellationService);
      const eventId = f.event.id;
      const admin = f.admin.account.id;
      const supervisor = f.reviewer.account.id;
      const deanship = f.admin.deanship.id;
      const recommended = await service.requestCancellation(eventId, supervisor, 'Recommend cancelling');
      await service.requestCancellation(eventId, supervisor, 'Recommend cancelling');
      for (const recipient of [admin, deanship]) {
        expect(await notices(eventId, recipient, 'CANCELLATION_RECOMMENDED')).toEqual([
          expect.objectContaining({ targetReference: `event-cancellation:${recommended.request.id}` }),
        ]);
      }
      await service.decideRecommendation(eventId, recommended.request.id, admin, 'FORWARD');
      for (const recipient of [supervisor, deanship]) expect(await notices(eventId, recipient, 'CANCELLATION_RECOMMENDATION_FORWARDED')).toHaveLength(1);
      await service.decideCancellation(eventId, recommended.request.id, deanship, 'DECLINE');
      for (const recipient of [supervisor, admin]) expect(await notices(eventId, recipient, 'CANCELLATION_REQUEST_DECLINED')).toHaveLength(1);
      const formal = await service.requestCancellation(eventId, admin, 'Formal cancellation');
      expect(await notices(eventId, deanship, 'CANCELLATION_REQUESTED')).toHaveLength(1);
      expect(await notices(eventId, supervisor, 'CANCELLATION_REQUESTED')).toHaveLength(0);
      await service.decideCancellation(eventId, formal.request.id, deanship, 'APPROVE');
      expect(await notices(eventId, admin, 'CANCELLATION_REQUEST_APPROVED')).toHaveLength(1);
      expect(await notices(eventId, admin, 'EVENT_CANCELLED')).toHaveLength(1);
    });

    it.each(['rejected', 'withdrawn'] as const)('T57 a submitted revision %s notifies participants while draft withdrawal is private', async mode => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await register(f);
      const eventId = f.event.id;
      const account = attendee.student.account.id;
      const revisions = app.get(EventRevisionsService);
      const privateCandidate = await propose(f);
      await revisions.withdrawRevision(eventId, privateCandidate.id, f.admin.account.id);
      expect(await notices(eventId, account, 'MATERIAL_REVISION_WITHDRAWN')).toHaveLength(0);
      const current = await propose(f);
      await submit(f, current.id);
      if (mode === 'rejected') await revisions.decideRevision(eventId, current.id, f.reviewer.account.id, 'REJECT', 'Rejected');
      else await revisions.withdrawRevision(eventId, current.id, f.admin.account.id);
      const kind = mode === 'rejected' ? 'MATERIAL_REVISION_REJECTED' : 'MATERIAL_REVISION_WITHDRAWN';
      expect(await notices(eventId, account, kind)).toEqual([expect.objectContaining({ targetReference: `event-revision:${current.id}` })]);
      await http().get(invitationUrl(attendee.registration.id)).set('Authorization', attendee.auth).expect(200);
    });

    it('T57 persisted notification rolls back with its transaction', async () => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await register(f);
      const eventId = f.event.id;
      const accountId = attendee.student.account.id;
      const before = await notices(eventId, accountId, 'MEETING_LINK_UPDATED');
      await expect(prisma.$transaction(async tx => {
        await notifyEventTransition(tx, {
          eventId, kind: 'MEETING_LINK_UPDATED', transitionId: randomUUID(), occurredAt: await clock(),
          title: 'Rollback probe', body: 'Notification should never be committed.', accountIds: [accountId, accountId],
        });
        expect(await tx.eventNotification.count({ where: { eventId, recipientAccountId: accountId, kind: 'MEETING_LINK_UPDATED' } })).toBe(before.length + 1);
        throw new Error('Deliberate transaction rollback');
      })).rejects.toThrow('Deliberate transaction rollback');
      expect(await notices(eventId, accountId, 'MEETING_LINK_UPDATED')).toEqual(before);
    });

    it('T58 has no manual reminder, attendance, certificate-issuance or broadcasting endpoint', async () => {
      const f = await registrationFixture();
      const token = await authorization(f.admin.account.id);
      for (const suffix of ['reminders', 'attendance', 'attendance/check-in', 'certificates/issue']) {
        await http().post(`/events/${f.event.id}/${suffix}`).set('Authorization', token).send({}).expect(404);
      }
      await http().post('/event-notifications/broadcast').set('Authorization', token).send({}).expect(404);
    });

    async function acceptedClub(f: Fixture) {
      const club = await createClub();
      const admin = await createAdmin(club.id);
      const supervisor = await createSupervisor([club.id]);
      const event = await prisma.event.findUniqueOrThrow({ where: { id: f.event.id } });
      const relation = await prisma.eventClub.create({ data: {
        eventId: event.id, clubId: club.id, status: 'ACCEPTED', acceptedRevision: event.revision,
        invitedByAccountId: f.admin.account.id, respondedByAccountId: admin.account.id, respondedAt: await clock(),
      } });
      return { club, admin, supervisor, relation };
    }

    it('T57 collaboration request and applied revision reach new and removed clubs and supervisors', async () => {
      const f = await registrationFixture({ isFree: true });
      const previous = await acceptedClub(f);
      const next = await createClub();
      const admin = await createAdmin(next.id);
      const supervisor = await createSupervisor([next.id]);
      const attendee = await register(f);
      const candidate = await propose(f, { collaboratingClubIds: [next.id] });
      const eventId = f.event.id;
      await submit(f, candidate.id);
      expect(await notices(eventId, admin.account.id, 'MATERIAL_REVISION_COLLABORATION_REQUESTED')).toHaveLength(1);
      expect(await notices(eventId, previous.admin.account.id, 'MATERIAL_REVISION_COLLABORATION_REQUESTED')).toHaveLength(0);
      const revisions = app.get(EventRevisionsService);
      await revisions.decideCollaboration(eventId, candidate.id, next.id, admin.account.id, 'ACCEPT');
      expect(await notices(eventId, supervisor.account.id, 'MATERIAL_REVISION_APPROVAL_REQUESTED')).toHaveLength(1);
      await revisions.decideRevision(eventId, candidate.id, supervisor.account.id, 'APPROVE');
      await apply(f, candidate.id);
      for (const recipient of [
        admin.account.id, supervisor.account.id, previous.admin.account.id, previous.supervisor.account.id,
        f.admin.account.id, f.reviewer.account.id, attendee.student.account.id,
      ]) expect(await notices(eventId, recipient, 'MATERIAL_REVISION_APPLIED')).toHaveLength(1);
      expect(await notices(eventId, previous.supervisor.account.id, 'MATERIAL_REVISION_APPROVAL_REQUESTED')).toHaveLength(0);
    });

    it('T57 9H.056-N sends exceptional notices for paid and compatible voluntary withdrawal evidence', async () => {
      const f = await profiledFixture();
      const eventId = f.event.id;
      const withdrawals = app.get(EventWithdrawalsService);
      const [paid, requested, approved, expired] = await seedCapturedCash(f, 4);
      const request = (row: typeof paid) =>
        withdrawals.requestWithdrawal(row.registration.id, row.student.account.id);
      await request(requested);
      for (const row of [approved, expired]) {
        const prior = await request(row);
        await withdrawals.decideWithdrawal(eventId, prior.id, f.admin.account.id, 'APPROVE');
        if (row === expired) {
          const past = new Date((await clock()).getTime() - 1_000);
          await prisma.eventWithdrawalRequest.update({ where: { id: prior.id }, data: { deadlineAt: past } });
          expect(await app.get(EventWithdrawalExpirationService).expireEventWithdrawals(eventId)).toBe(1);
          expect(await prisma.eventRefund.findUnique({ where: { paymentId: row.payment.id } }))
            .toMatchObject({ status: 'EXPIRED', reason: 'VOLUNTARY' });
        }
      }

      const candidate = await propose(f);
      await submit(f, candidate.id);
      await apply(f, candidate.id);
      const exceptional = (row: typeof paid) =>
        withdrawals.requestMaterialChangeWithdrawal(row.registration.id, row.student.account.id, 'Changed venue');
      for (const row of [paid, requested, approved, expired]) {
        expect(await notices(eventId, row.student.account.id, 'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE')).toHaveLength(1);
      }
      const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
      const startsAt = event.startsAt!;
      const recipientsAt = (at: Date) => prisma.$transaction(tx =>
        getMaterialWithdrawalRecipients(tx, eventId, candidate.id, at));
      expect(await recipientsAt(new Date(startsAt.getTime() - 1))).toContain(paid.student.account.id);
      expect(await recipientsAt(startsAt)).toEqual([]);
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(startsAt);
      try {
        await expect(exceptional(paid)).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'WITHDRAWAL_NOT_ALLOWED' }),
        });
      } finally {
        time.mockRestore();
      }
      for (const row of [paid, requested, approved, expired]) {
        await expect(exceptional(row)).resolves.toMatchObject({
          existingRequest: false, withdrawal: { kind: 'MATERIAL_CHANGE', status: 'APPROVED' },
        });
        await expect(exceptional(row)).resolves.toMatchObject({ existingRequest: true });
      }
      const remaining = await recipientsAt(await clock());
      for (const row of [paid, requested, approved, expired]) {
        expect(remaining).not.toContain(row.student.account.id);
      }
    });

    it('T57 9H.056-N excludes invalid payment, late confirmation, inactive accounts and organizers', async () => {
      const f = await profiledFixture();
      const eventId = f.event.id;
      const withdrawals = app.get(EventWithdrawalsService);
      const [invalid, wrongAmount, inactive, late] = await seedCapturedCash(f, 4);
      await prisma.eventRegistration.update({
        where: { id: invalid.registration.id }, data: { paymentStatus: 'PENDING' },
      });
      await prisma.payment.update({ where: { id: wrongAmount.payment.id }, data: { amount: '0.01' } });
      await prisma.account.update({ where: { id: inactive.student.account.id }, data: { status: 'DISABLED' } });
      const confirmedAfterRevision = new Date((await clock()).getTime() + DAY_MS);
      await prisma.eventRegistration.update({
        where: { id: late.registration.id }, data: { confirmedAt: confirmedAfterRevision },
      });

      const candidate = await propose(f);
      await submit(f, candidate.id);
      await apply(f, candidate.id);
      const applied = await prisma.eventRevision.findUniqueOrThrow({ where: { id: candidate.id } });
      expect(applied.resolvedAt!.getTime()).toBeLessThan(confirmedAfterRevision.getTime());
      const exceptional = (row: typeof invalid) =>
        withdrawals.requestMaterialChangeWithdrawal(row.registration.id, row.student.account.id, 'Changed venue');
      for (const [row, code] of [
        [invalid, 'WITHDRAWAL_NOT_ALLOWED'], [wrongAmount, 'PAYMENT_QUOTE_MISMATCH'],
        [late, 'WITHDRAWAL_NOT_ALLOWED'],
      ] as const) {
        expect(await notices(eventId, row.student.account.id, 'MATERIAL_REVISION_APPLIED')).toHaveLength(1);
        expect(await notices(eventId, row.student.account.id, 'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE')).toHaveLength(0);
        await expect(exceptional(row)).rejects.toMatchObject({ response: expect.objectContaining({ code }) });
      }
      for (const [accountId, ordinaryCount] of [[inactive.student.account.id, 0], [f.admin.account.id, 1]] as const) {
        expect(await notices(eventId, accountId, 'MATERIAL_REVISION_APPLIED')).toHaveLength(ordinaryCount);
        expect(await notices(eventId, accountId, 'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE')).toHaveLength(0);
      }
      await expect(exceptional(inactive)).rejects.toBeInstanceOf(ForbiddenException);
      const organizer = await prisma.eventRegistration.findFirstOrThrow({
        where: { eventId, accountId: f.admin.account.id, participationType: 'ORGANIZER' },
      });
      await expect(withdrawals.requestMaterialChangeWithdrawal(organizer.id, f.admin.account.id, 'Changed venue'))
        .rejects.toMatchObject({ response: expect.objectContaining({ code: 'ORGANIZER_PARTICIPATION' }) });

    });

    it('T57 9H.056-N excludes unresolved payment attempts and incompatible refund evidence', async () => {
      const f = await registrationFixture();
      const eventId = f.event.id;
      const withdrawals = app.get(EventWithdrawalsService);
      const unresolved = await confirmedCash(f);
      const historical = await confirmedCash(f);
      const incompatible = await confirmedCash(f);
      const prior = await withdrawals.requestWithdrawal(incompatible.registration.id, incompatible.student.account.id);
      await withdrawals.decideWithdrawal(eventId, prior.id, f.admin.account.id, 'APPROVE');
      await prisma.eventRefund.update({ where: { paymentId: incompatible.payment.id }, data: { reason: 'CAPACITY' } });
      const historicalId = historical.registration.id;
      const old = await prisma.payment.update({
        where: { id: historical.payment.id }, data: { status: 'REFUND_REQUIRED' },
      });
      await prisma.eventRefund.create({ data: {
        paymentId: old.id, registrationId: historicalId, generation: 1,
        method: 'IN_PERSON', amount: old.amount, currency: old.currency,
        status: 'REQUIRED', reason: 'LATE_CAPTURE', idempotencyKey: randomUUID(),
      } });
      await prisma.eventRegistration.update({ where: { id: historicalId }, data: { generation: 2 } });
      await prisma.payment.create({ data: {
        eventRegistrationId: historicalId, eventRegistrationGeneration: 2,
        method: 'IN_PERSON', provider: 'MANUAL', status: 'CONFIRMED',
        amount: old.amount, currency: old.currency, confirmedAt: await clock(), confirmedByAccountId: f.admin.account.id,
      } });
      const paymentWithAttempt = await prisma.payment.create({ data: {
        eventRegistrationId: unresolved.registration.id, eventRegistrationGeneration: 1,
        method: 'ONLINE', provider: 'SIMULATED', status: 'PROCESSING', amount: unresolved.payment.amount,
      } });
      const deadline = new Date(unresolved.registration.paymentDeadlineAt!);
      await prisma.paymentAttempt.create({ data: {
        paymentId: paymentWithAttempt.id, provider: 'SIMULATED', status: 'PROCESSING', idempotencyKey: randomUUID(),
        nominalDeadlineAt: deadline, processingGraceEndsAt: new Date(deadline.getTime() + 60_000),
      } });
      const candidate = await propose(f);
      await submit(f, candidate.id);
      await apply(f, candidate.id);
      const exceptional = (row: typeof unresolved) =>
        withdrawals.requestMaterialChangeWithdrawal(row.registration.id, row.student.account.id, 'Changed venue');
      for (const [row, code] of [
        [unresolved, 'PAYMENT_ALREADY_PROCESSING'], [historical, 'PREVIOUS_REFUND_UNRESOLVED'],
        [incompatible, 'REFUND_NOT_DUE'],
      ] as const) {
        expect(await notices(eventId, row.student.account.id, 'MATERIAL_REVISION_APPLIED')).toHaveLength(1);
        expect(await notices(eventId, row.student.account.id, 'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE')).toHaveLength(0);
        await expect(exceptional(row)).rejects.toMatchObject({ response: expect.objectContaining({ code }) });
      }
    });

    it('T57 9H.056-N capacity revision warnings distinguish attempts, replay and already-full revisions', async () => {
      const f = await profiledFixture();
      const eventId = f.event.id;
      const first = await online(f);
      const terminal = await first.signed('FAILED');
      await first.callbacks.processSignedEvent(terminal);
      const retry = await first.online.initiateOnlinePayment(first.student.account.id, first.registration.id);
      expect(retry.attemptId).not.toBe(first.payment.attemptId);
      const second = await online(f);
      const history = await online(f);
      await prisma.eventRegistration.update({
        where: { id: history.registration.id }, data: { generation: 2 },
      });
      const current = await history.online.initiateOnlinePayment(history.student.account.id, history.registration.id);
      expect(current.attemptId).not.toBe(history.payment.attemptId);
      const [winner] = await seedCapturedCash(f, 1);
      const firstRevision = await propose(f, { capacity: 1 });
      await submit(f, firstRevision.id);
      await apply(f, firstRevision.id);
      const capacityNotice = (id: string) => notices(eventId, id, 'PAYMENT_CAPACITY_INVALIDATED');
      const recipients = [first, second, history];
      const before = await Promise.all(recipients.map(row => capacityNotice(row.student.account.id)));
      expect(before.map(rows => rows.length)).toEqual([1, 1, 1]);
      const attempt = (id: string) => prisma.paymentAttempt.findUniqueOrThrow({ where: { id } });
      expect(await attempt(first.payment.attemptId)).toMatchObject({ status: 'FAILED', eventInvalidatedAt: null });
      for (const id of [retry.attemptId, second.payment.attemptId, history.payment.attemptId, current.attemptId]) {
        expect(await attempt(id)).toMatchObject({ status: 'PROCESSING', eventInvalidationReason: 'CAPACITY_FILLED' });
      }
      const replay = () => prisma.$transaction(async tx => {
        await lockEventWithClubs(tx, eventId);
        await reconcileRevisionPaymentTerms(tx, eventId, await clock());
      });
      await replay();
      const secondRevision = await propose(f, { capacity: 1, issuesCertificate: false });
      await submit(f, secondRevision.id);
      await apply(f, secondRevision.id);
      await replay();
      expect(await Promise.all(recipients.map(row => capacityNotice(row.student.account.id)))).toEqual(before);
      for (const row of recipients) {
        expect(await prisma.eventRegistration.findUnique({ where: { id: row.registration.id } }))
          .toMatchObject({ status: 'PENDING_PAYMENT', paymentStatus: 'PENDING' });
      }
      expect(await prisma.eventRegistration.findUnique({ where: { id: winner.registration.id } }))
        .toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
      expect(await prisma.eventRefund.count({ where: { registration: { eventId } } })).toBe(0);
    });

    it('T55 exceptional material-change withdrawal revokes the prior attendee invitation', async () => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await register(f);
      const id = attendee.registration.id;
      const candidate = await propose(f);
      await submit(f, candidate.id);
      await apply(f, candidate.id);
      const account = attendee.student.account.id;
      expect(await notices(f.event.id, account, 'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE')).toHaveLength(1);
      await app.get(EventWithdrawalsService).requestMaterialChangeWithdrawal(id, account, 'Cannot attend revised event');
      await http().get(invitationUrl(id)).set('Authorization', attendee.auth).expect(404);
      expect(await prisma.eventRegistration.findUnique({ where: { id } })).toMatchObject({
        status: 'CANCELLED', endReason: 'MATERIAL_CHANGE_WITHDRAWAL',
      });
      expect((await stored(id))[0].revokedAt).toBeInstanceOf(Date);
    });

it('T55 collaboration-based organizer conversion and historical refund preserve the current invitation generation', async () => {      const f = await registrationFixture();
      const attendee = await confirmedCash(f);
      const account = attendee.student.account.id;
      const id = attendee.registration.id;
      const eventId = f.event.id;
      const at = await clock();
     const collaborator = await createClub();

await addActiveMembership(
  collaborator.id,
  attendee.student.student.id,
);

const appointment = await prisma.boardAppointment.create({
  data: {
    clubId: collaborator.id,
    studentId: attendee.student.student.id,
    position: 'Board Member',
    startDate: new Date(at.getTime() - DAY_MS),
    endDate: new Date(at.getTime() + 60 * DAY_MS),
  },
});

await approveNewOrganizerCollaboration(
  f,
  collaborator,
);
      const generation = await stored(id);
      expect(generation.map(row => [row.generation, row.revokedAt !== null])).toEqual([[1, true], [2, false]]);
      expect(await notices(eventId, account, 'ORGANIZER_PARTICIPATION_CONVERTED')).toHaveLength(1);

      const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.id } });
      expect(refund).toMatchObject({ reason: 'ORGANIZER_CONVERSION', generation: 1 });
      const due = await notices(eventId, account, 'CASH_REFUND_DUE');
      expect(due).toHaveLength(1);
      expect(due[0].targetReference).toBe(`event-refund:${refund.id}`);
      await app.get(EventRefundsService).confirmCashRefund(eventId, refund.id, f.admin.account.id);
      const afterRefund = await stored(id);
      expect(afterRefund.map(row => [row.generation, row.revokedAt !== null])).toEqual([[1, true], [2, false]]);
      expect(await prisma.eventRegistration.findUnique({ where: { id } })).toMatchObject({
        generation: 2, participationType: 'ORGANIZER', status: 'CONFIRMED',
      });
await prisma.boardAppointment.update({
  where: {
    id: appointment.id,
  },
  data: {
    endedAt: await clock(),
  },
});

await http()
  .get(invitationUrl(id))
  .set('Authorization', attendee.auth)
  .expect(200);

expect(
  (await stored(id)).map(row => [
    row.generation,
    row.revokedAt !== null,
  ]),
).toEqual([
  [1, true],
  [2, false],
]);

expect(
  await notices(
    eventId,
    account,
    'ORGANIZER_PARTICIPATION_REVOKED',
  ),
).toHaveLength(0);

expect(
  await prisma.eventRegistration.findUnique({
    where: { id },
  }),
).toMatchObject({
  generation: 2,
  participationType: 'ORGANIZER',
  status: 'CONFIRMED',
  paymentStatus: 'NOT_REQUIRED',
});
    });

    it('T55/T57 duplicate historical payment and refund callbacks preserve the active organizer invitation', async () => {
      const f = await registrationFixture();
      const attendee = await online(f);
      const { id } = attendee.registration;
      const accountId = attendee.student.account.id;
      const eventId = f.event.id;
      const at = await clock();
     const collaborator = await createClub();

await addActiveMembership(
  collaborator.id,
  attendee.student.student.id,
);

await prisma.boardAppointment.create({
  data: {
    clubId: collaborator.id,
    studentId: attendee.student.student.id,
    position: 'Board Member',
    startDate: new Date(at.getTime() - DAY_MS),
    endDate: new Date(at.getTime() + 60 * DAY_MS),
  },
});

await approveNewOrganizerCollaboration(
  f,
  collaborator,
);

const eligibility = new EventEligibilityService(prisma);

await eligibility.getStudentEligibility(
  eventId,
  accountId,
);

await eligibility.getStudentEligibility(
  eventId,
  accountId,
);
      const [invitation] = await stored(id);
      expect(invitation).toMatchObject({ generation: 2, revokedAt: null });

      const capture = await attendee.signed('SUCCEEDED');
      await attendee.callbacks.processSignedEvent(capture);
      await attendee.callbacks.processSignedEvent(capture);
      const readRefund = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      const refund = await readRefund();
      expect(refund).toMatchObject({ generation: 1, status: 'REQUIRED' });
      expect(await notices(eventId, accountId, 'ONLINE_PAYMENT_CONFIRMED')).toHaveLength(0);
      expect(await notices(eventId, accountId, 'PAYMENT_REFUND_REQUIRED')).toHaveLength(1);

      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(eventId, refund.id, f.admin.account.id);
      const processing = await readRefund();
      const callback = app.get(SimulatedPaymentProvider).createSignedRefundEvent({
        operationId: processing.currentOperationId!, providerRefundRef: processing.providerRefundRef!,
        outcome: 'SUCCEEDED', amount: processing.amount.toFixed(2), currency: processing.currency, occurredAt: await clock(),
      });
      const refunds = app.get(EventRefundProviderEventsService);
      await refunds.processSignedEvent(callback);
      await refunds.processSignedEvent(callback);
      expect(await readRefund()).toMatchObject({ generation: 1, status: 'COMPLETED' });
      expect(await notices(eventId, accountId, 'ONLINE_REFUND_COMPLETED')).toHaveLength(1);
      expect(await prisma.eventRegistration.findUnique({ where: { id } })).toMatchObject({
        generation: 2, participationType: 'ORGANIZER', status: 'CONFIRMED', paymentStatus: 'NOT_REQUIRED',
      });
      expect(await stored(id)).toEqual([invitation]);
    });

    it('T57 applies inclusive local board dates and half-open membership dates to deduplicated recipients', async () => {
      const f = await registrationFixture({ isFree: true });
      const collaborator = await acceptedClub(f);
      const unrelated = await createAdmin((await createClub()).id);
      const occurredAt = await clock();
      const date = getLocalBoardDate(occurredAt);
      await prisma.boardAppointment.update({
        where: { id: collaborator.admin.appointment.id }, data: { startDate: date, endDate: date },
      });
      await prisma.membership.update({
        where: { id: collaborator.admin.membership.id }, data: { activatedAt: occurredAt },
      });
      const emit = (transitionId: string) => prisma.$transaction(tx => notifyEventTransition(tx, {
        eventId: f.event.id, kind: 'EVENT_CANCELLED', occurredAt, transitionId,
        includeParticipatingAdmins: true, additionalClubAdminIds: [collaborator.club.id, f.club.id],
        title: 'Recipient boundary verification', body: 'Recipient boundary verification',
      }));
      await emit('inclusive-start-and-end');
      const recipient = collaborator.admin.account.id;
      expect(await notices(f.event.id, recipient, 'EVENT_CANCELLED')).toHaveLength(1);
      expect(await notices(f.event.id, unrelated.account.id, 'EVENT_CANCELLED')).toHaveLength(0);
      await prisma.membership.update({
        where: { id: collaborator.admin.membership.id },
        data: { activatedAt: new Date(occurredAt.getTime() - DAY_MS), expiresAt: occurredAt },
      });
      await emit('exclusive-membership-end');
      expect(await notices(f.event.id, recipient, 'EVENT_CANCELLED')).toHaveLength(1);
      expect(await notices(f.event.id, f.admin.account.id, 'EVENT_CANCELLED')).toHaveLength(2);
    });

    it('T57 an organizer decline notifies the original requester and Deanship', async () => {
      const f = await registrationFixture({ isFree: true });
      const service = app.get(EventCancellationService);
      const eventId = f.event.id;
      const account = f.reviewer.account.id;
      const requested = await service.requestCancellation(eventId, account, 'Recommendation for review');
      await service.decideRecommendation(eventId, requested.request.id, f.admin.account.id, 'DECLINE');
      for (const recipient of [account, f.admin.deanship.id]) {
        expect(await notices(eventId, recipient, 'CANCELLATION_RECOMMENDATION_DECLINED')).toHaveLength(1);
      }
      expect(await notices(eventId, f.admin.account.id, 'EVENT_CANCELLED')).toHaveLength(0);
    });

    it.each(['revoked', 'expired membership', 'disabled', 'archived club', 'unaccepted'] as const)(
      'T57 excludes a collaborator administrator when %s',
      async mode => {
        const f = await registrationFixture({ isFree: true });
        const candidate = await acceptedClub(f);
        const clubId = candidate.club.id;
        const account = candidate.admin.account.id;
        const at = await clock();
        if (mode === 'revoked') {
          await prisma.clubAdminAssignment.update({ where: { id: candidate.admin.assignment.id }, data: {
            revokedAt: at, revokedById: f.admin.deanship.id,
          } });
        } else if (mode === 'expired membership') {
          await prisma.membership.updateMany({ where: { clubId, studentId: candidate.admin.student.id }, data: { expiresAt: at } });
        } else if (mode === 'disabled') {
          await prisma.account.update({ where: { id: account }, data: { status: 'DISABLED' } });
        } else if (mode === 'archived club') {
          await prisma.club.update({ where: { id: clubId }, data: { status: 'ARCHIVED' } });
        } else {
          await prisma.eventClub.update({ where: { id: candidate.relation.id }, data: {
            status: 'DECLINED', acceptedRevision: null,
          } });
        }
        await cancel(f);
        expect(await notices(f.event.id, account, 'EVENT_CANCELLED')).toHaveLength(0);
        expect(await notices(f.event.id, f.admin.account.id, 'EVENT_CANCELLED')).toHaveLength(1);
      },
    );

    it('T52 protected QR credentials authenticate their original generation', async () => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await register(f);
      const [row] = await stored(attendee.registration.id);
      const identity = { eventId: f.event.id, registrationId: attendee.registration.id, generation: row.generation };
      const credentials = revealEventInvitationCredentials(row.opaqueToken!, identity);
      expect(digestEventInvitationToken(credentials.opaqueToken) === row.tokenDigest).toBe(true);
      expect(() => revealEventInvitationCredentials(row.opaqueToken!, { ...identity, generation: row.generation + 1 })).toThrow();
    });

    it('T57 candidate collaborator rejection sends the terminal notice to the primary organizer and attendee', async () => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await register(f);
      const club = await createClub();
      const admin = await createAdmin(club.id);
      await prisma.club.update({ where: { id: club.id }, data: { supervisorId: f.reviewer.supervisor.id } });
      const candidate = await propose(f, { collaboratingClubIds: [club.id] });
      await submit(f, candidate.id);
      const eventId = f.event.id;
      expect(await notices(eventId, admin.account.id, 'MATERIAL_REVISION_COLLABORATION_REQUESTED')).toHaveLength(1);
      await app.get(EventRevisionsService).decideCollaboration(eventId, candidate.id, club.id, admin.account.id, 'DECLINE');
      for (const id of [attendee.student.account.id, f.admin.account.id, admin.account.id]) {
        expect(await notices(eventId, id, 'MATERIAL_REVISION_REJECTED')).toHaveLength(1);
      }
      expect(await notices(eventId, f.admin.deanship.id, 'MATERIAL_REVISION_APPROVAL_REQUESTED')).toHaveLength(0);
    });

  });

  describe('Sprint 9G - event finances and expenses', () => {
    let app: INestApplication;
    let finances: EventFinancesService;
    const readEvent = (id: string) => prisma.event.findUniqueOrThrow({ where: { id } });
    const clock = async () => (await prisma.$queryRaw<{ now: Date }[]> `SELECT clock_timestamp() AS now`)[0].now;
    const http = () => request(app.getHttpServer());
    type Fixture = Awaited<ReturnType<typeof registrationFixture>>;

    beforeAll(async () => {
      const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = trackTestDatabaseResource(module.createNestApplication({ logger: false }), application => application.close());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();
      finances = app.get(EventFinancesService);
    });

    afterAll(async () => { await closeTestDatabaseResource(app); });

    async function auth(id: string, role = 'STUDENT') {
      const token = await new JwtService().signAsync({ sub: id, role, purpose: 'access' }, {
        secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '5m',
      });
      return `Bearer ${token}`;
    }

    async function setEventEnd(f: Fixture, offsetMs: number) {
      const endsAt = new Date((await clock()).getTime() + offsetMs);
      const startsAt = new Date(endsAt.getTime() - 2 * DAY_MS);
      await prisma.event.update({ where: { id: f.event.id }, data: {
        endsAt, startsAt, registrationDeadlineAt: new Date(startsAt.getTime() - DAY_MS),
      } });
      return endsAt;
    }

    async function expenseSnapshot(
      eventId: string,
      accountId: string,
    ): Promise<string> {
      const list = await finances.listExpenses(
        eventId,
        accountId,
      );

      return list.snapshot;
    }

    async function createExpense(
      f: Fixture,
      amount = '2.35',
    ) {
      const snapshot = await expenseSnapshot(
        f.event.id,
        f.admin.account.id,
      );

      return finances.createExpense(
        f.event.id,
        f.admin.account.id,
        {
          label: 'Room hire',
          amount,
        },
        snapshot,
      );
    }

    async function paidCash(f: Fixture) {
      const attendee = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id);
      return attendee;
    }

    async function startOnline(f: Fixture) {
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const services = eventOnlinePaymentServices();
      const payment = await services.online.initiateOnlinePayment(student.account.id, registration.id);
      const sign = (outcome: ProviderPaymentOutcome) => createEventProviderCallback(services.provider, payment.attemptId, outcome);
      return { student, registration, payment, sign, ...services };
    }

    async function collaborator(f: Fixture) {
      const club = await createClub();
      const admin = await createAdmin(club.id);
      const event = await readEvent(f.event.id);
      await prisma.eventClub.create({ data: {
        eventId: event.id, clubId: club.id, status: 'ACCEPTED', acceptedRevision: event.revision,
        invitedByAccountId: f.admin.account.id, respondedByAccountId: admin.account.id, respondedAt: await clock(),
      } });
      return { club, admin };
    }

    const read = (f: Fixture) => finances.getFinances(f.event.id, f.admin.account.id);
    const clubRoute = (clubId: string) => `/clubs/${clubId}/admin/finances/memberships`;
    const zero = {
      currency: 'ILS', grossRevenue: '0.00', completedRefunds: '0.00', refundDue: '0.00',
      expiredRefundAmount: '0.00', pendingAmount: '0.00', expenses: '0.00', netRevenue: '0.00',
      netContribution: '0.00', netRevenueAfterLiabilities: '0.00', netContributionAfterLiabilities: '0.00',
    };

    it('T49 returns zero financial totals for a free attendee and organizer participation', async () => {
      const f = await registrationFixture({ isFree: true });
      const student = await createStudent();
      await registrationService().register(f.event.id, student.account.id);
      expect(await prisma.eventRegistration.count({ where: { eventId: f.event.id, participationType: 'ORGANIZER' } })).toBeGreaterThan(0);
      expect(await read(f)).toMatchObject(zero);
    });

    it('T49 recognizes each capture once and quotes unsettled registrations once', async () => {
      const f = await registrationFixture({ nonMemberFee: '20.29' });
      expect(await read(f)).toMatchObject(zero);
      const cash = await createPendingCashAttendee(f.event.id);
      const failed = await startOnline(f);
      const online = await startOnline(f);
      const unselected = await createStudent();
      await registrationService().register(f.event.id, unselected.account.id);
      await failed.callbacks.processSignedEvent(await failed.sign('FAILED'));
      expect(await read(f)).toMatchObject({ ...zero, pendingAmount: '81.16' });

      const retried = await failed.online.initiateOnlinePayment(failed.student.account.id, failed.registration.id);
      expect(retried.attemptId).not.toBe(failed.payment.attemptId);
      await failed.callbacks.processSignedEvent(await createEventProviderCallback(failed.provider, retried.attemptId, 'FAILED'));
      expect(await read(f)).toMatchObject({ ...zero, pendingAmount: '81.16' });

      const finalAttempt = await failed.online.initiateOnlinePayment(failed.student.account.id, failed.registration.id);
      expect(finalAttempt.attemptId).not.toBe(retried.attemptId);
      const retriedCapture = await createEventProviderCallback(failed.provider, finalAttempt.attemptId, 'SUCCEEDED');
      await failed.callbacks.processSignedEvent(retriedCapture);
      const capture = await online.sign('SUCCEEDED');
      await online.callbacks.processSignedEvent(capture);
      await online.callbacks.processSignedEvent(capture);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, cash.payment.id);
      expect(await read(f)).toMatchObject({
        ...zero, grossRevenue: '60.87', pendingAmount: '20.29',
        netRevenue: '60.87', netContribution: '60.87',
        netRevenueAfterLiabilities: '60.87', netContributionAfterLiabilities: '60.87',
      });
    });

    it('T48/T49 keeps cancelled receipts, separates cash liabilities, and preserves primary ownership', async () => {
      const f = await registrationFixture({ nonMemberFee: '21.43' });
      const cash = await paidCash(f);
      const partner = await collaborator(f);
      const online = await startOnline(f);
      await online.callbacks.processSignedEvent(await online.sign('SUCCEEDED'));
      await app.get(EventCancellationService).cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancelled');
      expect(await read(f)).toMatchObject({
        grossRevenue: '42.86', completedRefunds: '0.00', refundDue: '42.86', netRevenue: '42.86',
        netContributionAfterLiabilities: '0.00', pendingAmount: '0.00',
      });

      const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: cash.payment.id } });
      await app.get(EventRefundsService).confirmCashRefund(f.event.id, refund.id, f.admin.account.id);
      const expected = { grossRevenue: '42.86', completedRefunds: '21.43', refundDue: '21.43', netRevenue: '21.43' };
      expect(await read(f)).toMatchObject(expected);
      const primary = await http().get(clubRoute(f.club.id)).set('Authorization', await auth(f.admin.account.id)).expect(200);
      expect(primary.body).toMatchObject({
        income: { membership: '0.00' }, current: expect.any(Object), reportingPeriod: expect.any(Object), history: [],
        balance: { membershipIncome: '0.00', eventGrossRevenue: '42.86', completedEventRefunds: '21.43',
          outstandingEventRefunds: '21.43', eventExpenses: '0.00', amount: '21.43', amountAfterEventLiabilities: '0.00' },
      });
      const partnerToken = await auth(partner.admin.account.id);
      const secondary = await http().get(clubRoute(partner.club.id)).set('Authorization', partnerToken).expect(200);
      expect(secondary.body.balance).toMatchObject({ eventGrossRevenue: '0.00', completedEventRefunds: '0.00', eventExpenses: '0.00', amount: '0.00' });
      await http().get(clubRoute(f.club.id)).set('Authorization', partnerToken).expect(403);
      await prisma.eventClub.updateMany({ where: { eventId: f.event.id, clubId: partner.club.id }, data: { status: 'DECLINED', acceptedRevision: null } });
      expect(await read(f)).toMatchObject(expected);
    });

    it('lets staff view club finances without changing them', async () => {
      const f = await registrationFixture({ isFree: false });
      await paidCash(f);
      const own = await http().get(clubRoute(f.club.id)).set('Authorization', await auth(f.admin.account.id)).expect(200);

      const student = await createStudent();
      const past = new Date((await clock()).getTime() - DAY_MS);
      const fee = await prisma.clubMembershipFeeVersion.findFirstOrThrow({ where: { clubId: f.club.id } });
      const expired = await prisma.membershipApplication.create({ data: {
  clubId: f.club.id,
  studentId: student.student.id,
  feeType: 'FIRST_TIME',
  quotedAmount: '10.00',
  feeVersionId: fee.id,
  submittedAt: new Date(past.getTime() - DAY_MS),
  paymentDeadlineAt: past,
  originalDeadlineAt: past,
} });

      const deanship = await auth(f.admin.deanship.id, 'DEANSHIP');
      const supervisor = await auth(f.reviewer.account.id, 'SUPERVISOR');
      for (const token of [deanship, supervisor]) {
        const seen = await http().get(clubRoute(f.club.id)).set('Authorization', token).expect(200);
        expect(seen.body.balance).toEqual(own.body.balance);
        expect(seen.body.history).toEqual(own.body.history);
      }
      expect(await prisma.membershipApplication.findUniqueOrThrow({ where: { id: expired.id } })).toEqual(expired);

      const other = await createClub();
      await http().get(clubRoute(other.id)).set('Authorization', deanship).expect(200);
      await http().get(clubRoute(other.id)).set('Authorization', supervisor).expect(403);
      await http().get(clubRoute(randomUUID())).set('Authorization', deanship).expect(404);
      await http().get(clubRoute(f.club.id)).set('Authorization', await auth(student.account.id)).expect(403);

      await prisma.account.update({ where: { id: f.reviewer.account.id }, data: { status: 'DISABLED' } });
      const disabled = await http().get(clubRoute(f.club.id)).set('Authorization', supervisor);
      expect([401, 403]).toContain(disabled.status);
    });

    it('T49 preserves verified late capture and liability through completed refund', async () => {
      const f = await registrationFixture({ nonMemberFee: '25.17' });
      const attendee = await startOnline(f);
      await app.get(EventCancellationService).cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancelled before capture');
      const capture = await attendee.sign('SUCCEEDED');
      await attendee.callbacks.processSignedEvent(capture);
      await attendee.callbacks.processSignedEvent(capture);
      expect(await prisma.payment.findUnique({ where: { id: attendee.payment.paymentId } })).toMatchObject({ confirmedAt: null, status: 'REFUND_REQUIRED' });
      expect(await read(f)).toMatchObject({
        grossRevenue: '25.17', refundDue: '25.17', netRevenueAfterLiabilities: '0.00',
      });
      let refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(f.event.id, refund.id, f.admin.account.id);
      refund = await prisma.eventRefund.findUniqueOrThrow({ where: { id: refund.id } });
      expect(refund).toMatchObject({ status: 'PROCESSING', currentOperationId: expect.any(String) });
      const signed = app.get(SimulatedPaymentProvider).createSignedRefundEvent({
        operationId: refund.currentOperationId!, providerRefundRef: refund.providerRefundRef!,
        outcome: 'SUCCEEDED', amount: refund.amount.toFixed(2), currency: refund.currency, occurredAt: await clock(),
      });
      await app.get(EventRefundProviderEventsService).processSignedEvent(signed);
      expect(await read(f)).toMatchObject({
        ...zero, grossRevenue: '25.17', completedRefunds: '25.17',
      });
    });

    it('T50 validates expense HTTP input and confirms original audit and removal evidence', async () => {
      const f = await registrationFixture();
      await setEventEnd(f, -DAY_MS);
      const token = await auth(f.admin.account.id);
      const path = `/events/${f.event.id}/expenses`;
      const initialSnapshot = await expenseSnapshot(f.event.id, f.admin.account.id);
      for (const body of [
        { label: 'Room', amount: 1 }, { label: 'Room', amount: null }, { label: null, amount: '1.00' },
        { label: 'Room', amount: '1.00', currency: 'USD' }, { label: 'Room', amount: '1.00', eventId: f.event.id },
        { label: 'Room', amount: '1.00', createdById: f.admin.account.id },
      ]) await http().post(path).set('Authorization', token).set('x-expense-snapshot', initialSnapshot).send(body).expect(400);
      const created = await http().post(path).set('Authorization', token).set('x-expense-snapshot', initialSnapshot).send({ label: '   Room   ', amount: '1.29' }).expect(201);
      expect(created.body).toMatchObject({ label: 'Room', amount: '1.29', currency: 'ILS', createdById: f.admin.account.id, removedAt: null });
      const item = `${path}/${created.body.id}`;
      const createdSnapshot = await expenseSnapshot(f.event.id, f.admin.account.id);
      await http().patch(item).set('Authorization', token).set('x-expense-snapshot', createdSnapshot).send({}).expect(400);
      const updated = await http().patch(item).set('Authorization', token).set('x-expense-snapshot', createdSnapshot).send({ amount: '2.37' }).expect(200);
      expect(updated.body).toMatchObject({ amount: '2.37', createdById: f.admin.account.id, updatedById: f.admin.account.id, createdAt: created.body.createdAt });
      expect(new Date(updated.body.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(created.body.updatedAt).getTime());
      expect(await read(f)).toMatchObject({ expenses: '2.37', netContribution: '-2.37' });
      const updatedSnapshot = await expenseSnapshot(f.event.id, f.admin.account.id);
      const removed = await http().delete(item).set('Authorization', token).set('x-expense-snapshot', updatedSnapshot).expect(200);
      expect(removed.body.removedAt).toEqual(expect.any(String));
      const removedSnapshot = await expenseSnapshot(f.event.id, f.admin.account.id);
      expect((await http().delete(item).set('Authorization', token).set('x-expense-snapshot', removedSnapshot).expect(200)).body).toEqual(removed.body);
      const retained = await prisma.eventExpense.findUniqueOrThrow({ where: { id: created.body.id } });
      expect(retained.removedAt?.toISOString()).toBe(removed.body.removedAt);
      await http().patch(item).set('Authorization', token).set('x-expense-snapshot', removedSnapshot).send({ label: 'Forbidden' }).expect(404);
      expect((await http().get(path).set('Authorization', token).expect(200)).body).toMatchObject({ total: '0.00', items: [] });
      expect(await read(f)).toMatchObject({ expenses: '0.00', netContribution: '0.00' });
    });
    it.each(['upcoming', 'ongoing', 'closed', 'cancelled'] as const)(
      'T50 rejects expense changes and first filing when the event is %s',
      async mode => {
        const f = await registrationFixture();
        if (mode === 'ongoing') await setEventEnd(f, DAY_MS);
        if (mode === 'closed') await setEventEnd(f, -8 * DAY_MS);
        if (mode === 'cancelled') {
          await app.get(EventCancellationService).cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancelled before conclusion');
        }
        const expected = { upcoming: 'NOT_OPEN', ongoing: 'NOT_OPEN', closed: 'CLOSED', cancelled: 'UNAVAILABLE' };
        const path = `/events/${f.event.id}/expenses`;
        const token = await auth(f.admin.account.id);
        const view = await http().get(path).set('Authorization', token).expect(200);
        expect(view.body.expenseWindow).toMatchObject({ state: expected[mode], canManageExpenses: false, canFileExpenses: false });
        if (mode === 'cancelled') expect(view.body.expenseWindow).toMatchObject({ opensAt: null, closesAt: null });
        await http().post(path).set('Authorization', token).set('x-expense-snapshot', view.body.snapshot).send({ label: 'Room', amount: '1.00' }).expect(409);
        await http().post(`${path}/file`).set('Authorization', token).set('x-expense-snapshot', view.body.snapshot).send({}).expect(409);
        expect(await prisma.eventExpense.count({ where: { eventId: f.event.id } })).toBe(0);
        expect((await readEvent(f.event.id)).expensesFiledAt).toBeNull();
      },
    );

    it('T50 date-only conclusion uses local midnight and exact timestamps take precedence', async () => {
      const f = await registrationFixture();
      const endDate = new Date('2025-03-27T00:00:00.000Z');
      await prisma.event.update({ where: { id: f.event.id }, data: { endsAt: null, endDate } });
      const legacy = await read(f);
      expect(legacy.expenseWindow).toMatchObject({
        opensAt: new Date('2025-03-27T22:00:00.000Z'), closesAt: new Date('2025-04-03T22:00:00.000Z'),
      });
      const endsAt = new Date('2025-03-27T19:15:00.000Z');
      expect(await prisma.event.update({ where: { id: f.event.id }, data: { endsAt } })).toMatchObject({ endsAt, endDate });
      expect((await read(f)).expenseWindow.opensAt).toEqual(endsAt);
      const startsAt = new Date('2025-03-27T18:00:00.000Z');
      await prisma.event.update({ where: { id: f.event.id }, data: { endsAt: null, endDate: null, startsAt } });
      expect((await read(f)).expenseWindow.opensAt).toEqual(startsAt);
    });

    it('T50 rejects cross-event expense IDs and retains native expense constraints', async () => {
      const first = await registrationFixture();
      await setEventEnd(first, -DAY_MS);
      const expense = await createExpense(first);
      const second = await registrationFixture();
      await setEventEnd(second, -DAY_MS);
      const path = `/events/${second.event.id}/expenses/${expense.id}`;
      const token = await auth(second.admin.account.id);
      const snapshot = await expenseSnapshot(second.event.id, second.admin.account.id);
      await http().patch(path).set('Authorization', token).set('x-expense-snapshot', snapshot).send({ amount: '1.00' }).expect(404);
      await http().delete(path).set('Authorization', token).set('x-expense-snapshot', snapshot).expect(404);
      await expect(prisma.eventExpense.update({ where: { id: expense.id }, data: { amount: '0.00' } }))
        .rejects.toThrow('s9_expense_amount_positive');
      await expect(prisma.eventExpense.update({ where: { id: expense.id }, data: { currency: 'USD' } }))
        .rejects.toThrow('s9_expense_currency_ils');
      const retained = await prisma.eventExpense.findUniqueOrThrow({ where: { id: expense.id } });
      expect(retained).toMatchObject({ eventId: first.event.id, currency: 'ILS', removedAt: null, label: expense.label });
      expect(retained.amount.toFixed(2)).toBe(expense.amount);
    });

    it.each(['create', 'update', 'remove'] as const)(
      'T50 concurrent %s and filing preserve the durable locked expense state',
      async mode => {
        const f = await registrationFixture();
        const eventId = f.event.id;
        const admin = f.admin.account.id;
        await setEventEnd(f, -DAY_MS);
        const initial = mode === 'create' ? undefined : await createExpense(f);
        const snapshot = await expenseSnapshot(
          eventId,
          admin,
        );

        const mutate = () =>
          mode === 'create'
            ? finances.createExpense(
                eventId,
                admin,
                {
                  label: 'Room hire',
                  amount: '2.35',
                },
                snapshot,
              )
            : mode === 'update'
              ? finances.updateExpense(
                  eventId,
                  initial!.id,
                  admin,
                  { amount: '5.67' },
                  snapshot,
                )
              : finances.removeExpense(
                  eventId,
                  initial!.id,
                  admin,
                  snapshot,
                );

        const [mutation, filing] =
          await Promise.allSettled([
            mutate(),

            finances.fileExpenses(
              eventId,
              admin,
              snapshot,
            ),
          ]);

        const durable = await readEvent(eventId);

        if (filing.status === 'fulfilled') {
          expect(mutation.status).toBe('rejected');

          if (mutation.status === 'rejected') {
            expect(mutation.reason).toMatchObject({
              response: {
                code: 'EXPENSE_WINDOW_CLOSED',
              },
            });
          }

          expect(durable).toMatchObject({
            expensesFiledAt: expect.any(Date),
            expensesFiledByAccountId: admin,
          });
        } else {
          expect(mutation.status).toBe('fulfilled');

          expect(filing.reason).toMatchObject({
            response: {
              code: 'EXPENSE_SNAPSHOT_CHANGED',
            },
          });

          expect(durable.expensesFiledAt).toBeNull();
        }

        const applied =
          mutation.status === 'fulfilled';

        const expectedAmount =
          mode === 'create'
            ? applied
              ? '2.35'
              : '0.00'
            : mode === 'update'
              ? applied
                ? '5.67'
                : '2.35'
              : applied
                ? '0.00'
                : '2.35';

        const totals = await read(f);

        expect(totals.expenses).toBe(
          expectedAmount,
        );

        if (filing.status === 'rejected') {
          await finances.fileExpenses(
            eventId,
            admin,

            await expenseSnapshot(
              eventId,
              admin,
            ),
          );

          expect(
            (await readEvent(eventId)).expensesFiledAt,
          ).not.toBeNull();
        }

        const filedEvent = await readEvent(eventId);
        expect(await read(f)).toMatchObject({
          expenses: expectedAmount,
          expenseWindow: { state: 'FILED' },
        });
        if (filing.status === 'fulfilled') expect(filing.value.expenses).toBe(expectedAmount);
        if (mutation.status === 'fulfilled') {
          expect(mutation.value.updatedAt.getTime()).toBeLessThanOrEqual(filedEvent.expensesFiledAt!.getTime());
        }
        await expect(mutate()).rejects.toMatchObject({ response: { code: 'EXPENSE_WINDOW_CLOSED' } });
        expect(await readEvent(eventId)).toEqual(filedEvent);
      },
    );

    it('T50 simultaneous filing locks an empty expense list and preserves the first actor and timestamp', async () => {
      const f = await registrationFixture();
      const deputy = await createAdmin(f.club.id, 'SECOND_ADMIN');
      await setEventEnd(f, -DAY_MS);
      const eventId = f.event.id;
      const snapshot = await expenseSnapshot(
        eventId,
        f.admin.account.id,
      );

      const filed = await Promise.all(
        [
          f.admin.account.id,
          deputy.account.id,
        ].map(id =>
          finances.fileExpenses(
            eventId,
            id,
            snapshot,
          ),
        ),
      );
      const durable = await readEvent(eventId);
      expect([f.admin.account.id, deputy.account.id]).toContain(durable.expensesFiledByAccountId);
      for (const response of filed) expect(response).toMatchObject({
        expenses: '0.00', expensesFiledByAccountId: durable.expensesFiledByAccountId,
        expenseWindow: { state: 'FILED', filedAt: durable.expensesFiledAt, canManageExpenses: false },
      });
      const path = `/events/${eventId}/expenses`;
      const token = await auth(deputy.account.id);
      await http().post(`${path}/file`).set('Authorization', token).set('x-expense-snapshot', snapshot).send({ filedAt: '2025-01-01' }).expect(400);
      const replay = await http().post(`${path}/file`).set('Authorization', token).set('x-expense-snapshot', snapshot).send({}).expect(201);
      expect(replay.body.expenseWindow.filedAt).toBe(durable.expensesFiledAt!.toISOString());
      await http().post(path).set('Authorization', token).set('x-expense-snapshot', snapshot).send({ label: 'Room', amount: '1.00' }).expect(409);
      expect(await readEvent(eventId)).toEqual(durable);
    });

    it(
      'rejects stale expense snapshots without overwriting newer changes',
      async () => {
        const f = await registrationFixture();

        await setEventEnd(f, -DAY_MS);

        const eventId = f.event.id;
        const admin = f.admin.account.id;

        const expense = await createExpense(f);

        const staleSnapshot =
          await expenseSnapshot(
            eventId,
            admin,
          );

        await finances.updateExpense(
          eventId,
          expense.id,
          admin,
          { amount: '5.67' },
          staleSnapshot,
        );

        await expect(
          finances.updateExpense(
            eventId,
            expense.id,
            admin,
            { amount: '9.99' },
            staleSnapshot,
          ),
        ).rejects.toMatchObject({
          response: {
            code: 'EXPENSE_SNAPSHOT_CHANGED',
          },
        });

        await expect(
          finances.removeExpense(
            eventId,
            expense.id,
            admin,
            staleSnapshot,
          ),
        ).rejects.toMatchObject({
          response: {
            code: 'EXPENSE_SNAPSHOT_CHANGED',
          },
        });

        await expect(
          finances.fileExpenses(
            eventId,
            admin,
            staleSnapshot,
          ),
        ).rejects.toMatchObject({
          response: {
            code: 'EXPENSE_SNAPSHOT_CHANGED',
          },
        });

        await expect(
          finances.createExpense(
            eventId,
            admin,
            {
              label: 'Unreviewed expense',
              amount: '1.00',
            },
            staleSnapshot,
          ),
        ).rejects.toMatchObject({
          response: {
            code: 'EXPENSE_SNAPSHOT_CHANGED',
          },
        });

        const latest = await finances.listExpenses(
          eventId,
          admin,
        );

        expect(latest.total).toBe('5.67');
        expect(latest.count).toBe(1);
        expect(latest.snapshot).not.toBe(
          staleSnapshot,
        );

        expect(
          (await readEvent(eventId)).expensesFiledAt,
        ).toBeNull();

        await finances.fileExpenses(
          eventId,
          admin,
          latest.snapshot,
        );

        expect(
          (await readEvent(eventId)).expensesFiledAt,
        ).not.toBeNull();
      },
    );

    it(
      'requires a valid expense snapshot on mutation requests',
      async () => {
        const f = await registrationFixture();

        await setEventEnd(f, -DAY_MS);

        const token = await auth(
          f.admin.account.id,
        );

        const path =
          `/events/${f.event.id}/expenses`;

        const body = {
          label: 'Room hire',
          amount: '2.35',
        };

        await http()
          .post(path)
          .set('Authorization', token)
          .send(body)
          .expect(400);

        await http()
          .post(path)
          .set('Authorization', token)
          .set('x-expense-snapshot', 'invalid')
          .send(body)
          .expect(400);

        expect(
          await prisma.eventExpense.count({
            where: {
              eventId: f.event.id,
            },
          }),
        ).toBe(0);

        const snapshot =
          await expenseSnapshot(
            f.event.id,
            f.admin.account.id,
          );

        await http()
          .post(path)
          .set('Authorization', token)
          .set('x-expense-snapshot', snapshot)
          .send(body)
          .expect(201);

        await http()
          .post(path)
          .set('Authorization', token)
          .set('x-expense-snapshot', snapshot)
          .send(body)
          .expect(409);
      },
    );

    it('T51 all finance and expense routes enforce auth and UUID parsing', async () => {
      const f = await registrationFixture();
      const token = await auth(f.admin.account.id);
      const id = f.event.id;
      const expenseId = randomUUID();
      const routes = [
        ['get', 'finances'], ['get', 'expenses'], ['post', 'expenses'],
        ['patch', `expenses/${expenseId}`], ['delete', `expenses/${expenseId}`], ['post', 'expenses/file'],
      ] as const;
      for (const [method, suffix] of routes) {
        await http()[method](`/events/${id}/${suffix}`).expect(401);
        await http()[method](`/events/invalid/${suffix}`).set('Authorization', token).expect(400);
      }
      await http().patch(`/events/${id}/expenses/invalid`).set('Authorization', token).send({ amount: '1.00' }).expect(400);
      await http().delete(`/events/${id}/expenses/invalid`).set('Authorization', token).expect(400);
    });

    it('T51 authorized readers have no mutation rights or access to private financial identities', async () => {
      const f = await registrationFixture();
      const partner = await collaborator(f);
      const captured = await paidCash(f);
      await setEventEnd(f, -DAY_MS);
      const expense = await createExpense(f);
      const path = `/events/${f.event.id}`;
      const readers = [
        [partner.admin.account.id, 'STUDENT', 'COLLABORATOR_ADMIN'],
        [f.reviewer.account.id, 'SUPERVISOR', 'SUPERVISOR'],
        [f.admin.deanship.id, 'DEANSHIP', 'DEANSHIP'],
      ];
      for (const [id, role, access] of readers) {
        const token = await auth(id, role);
        const summary = await http().get(`${path}/finances`).set('Authorization', token).expect(200);
        expect(summary.body).toMatchObject({
          access, informationalOnly: true, grossRevenue: '20.00', expenses: '2.35', expensesFiledByAccountId: null,
          expenseWindow: { state: 'OPEN', canManageExpenses: false, canFileExpenses: false },
        });
        const list = await http().get(`${path}/expenses`).set('Authorization', token).expect(200);
        expect(list.body).toMatchObject({ access, items: [{ id: expense.id, amount: '2.35' }] });
        expect(list.body.items[0]).not.toHaveProperty('createdById');
        expect(list.body.items[0]).not.toHaveProperty('updatedById');
        const response = JSON.stringify([list.body, summary.body]);
        expect(response).not.toMatch(/providerSecret|providerPaymentId|passwordHash|studentId/);
        expect(response).not.toContain(captured.student.account.id);
        expect(response).not.toContain(captured.payment.id);
        await http().post(`${path}/expenses`).set('Authorization', token).set('x-expense-snapshot', list.body.snapshot).send({ label: 'No', amount: '1.00' }).expect(403);
        await http().patch(`${path}/expenses/${expense.id}`).set('Authorization', token).set('x-expense-snapshot', list.body.snapshot).send({ amount: '1.00' }).expect(403);
        await http().delete(`${path}/expenses/${expense.id}`).set('Authorization', token).set('x-expense-snapshot', list.body.snapshot).expect(403);
        await http().post(`${path}/expenses/file`).set('Authorization', token).set('x-expense-snapshot', list.body.snapshot).send({}).expect(403);
      }
      expect(await prisma.eventExpense.count({ where: { eventId: f.event.id } })).toBe(1);
      expect(await readEvent(f.event.id)).toMatchObject({ expensesFiledAt: null });
    });

    it('T51 denies ordinary students, unrelated staff, and former or ineffective administrators', async () => {
      const f = await registrationFixture();
      const partner = await collaborator(f);
      const stranger = await createStudent();
      const unrelatedClub = await createClub();
      const unrelated = await createAdmin(unrelatedClub.id);
      const supervisor = await createSupervisor([unrelatedClub.id]);
      const revoked = await createAdmin(f.club.id, 'SECOND_ADMIN');
      await prisma.clubAdminAssignment.update({ where: { id: revoked.assignment.id }, data: {
        revokedAt: await clock(), revokedById: f.admin.deanship.id,
      } });
      await prisma.eventClub.updateMany({ where: { eventId: f.event.id, clubId: partner.club.id }, data: {
        status: 'DECLINED', acceptedRevision: null,
      } });
      for (const id of [stranger.account.id, unrelated.account.id, supervisor.account.id, partner.admin.account.id, revoked.account.id]) {
        await expect(finances.getFinances(f.event.id, id)).rejects.toBeInstanceOf(ForbiddenException);
        await expect(finances.listExpenses(f.event.id, id)).rejects.toBeInstanceOf(ForbiddenException);
      }
      await prisma.account.update({ where: { id: f.admin.account.id }, data: { status: 'DISABLED' } });
      await expect(finances.getFinances(f.event.id, f.admin.account.id)).rejects.toBeInstanceOf(ForbiddenException);
      await http().get(`/events/${f.event.id}/finances`).set('Authorization', await auth(stranger.account.id)).expect(403);
    });

    it('T48 combines actual membership income, multiple primary events, and recorded expenses', async () => {
      const f = await registrationFixture({ nonMemberFee: '20.71' });
      const member = await createStudent();
      const applications = app.get(MembershipApplicationsService);
      const payments = app.get(PaymentsService);
      const { application } = await applications.createOrdinaryApplication(member.account.id, f.club.id);
      const { payment } = await payments.selectCashPayment(member.account.id, application.id);
      await payments.confirmCashPayment(f.admin.account.id, f.club.id, payment.id);
      await paidCash(f);

      const otherDto = createDto(f.club.id);
      otherDto.nonMemberFee = '14.13';
      const other = await service.createDraft(f.admin.account.id, otherDto);
      await service.submitEvent(other.id, f.admin.account.id, 1);
      await f.approvals.decide(other.id, f.reviewer.account.id, f.decisionDto, 'APPROVED');
      await f.approvals.decide(other.id, f.admin.deanship.id, f.decisionDto, 'APPROVED');
      await paidCash({ ...f, event: other });
      await setEventEnd(f, -DAY_MS);
      const expense = await createExpense(f, '2.35');
      const token = await auth(f.admin.account.id);
      const ledger = async () => (await http().get(clubRoute(f.club.id)).set('Authorization', token).expect(200)).body;
      const totals = { membershipIncome: '30.00', eventGrossRevenue: '34.84', completedEventRefunds: '0.00', outstandingEventRefunds: '0.00' };
      expect(await ledger()).toMatchObject({
        income: { membership: '30.00', cash: '30.00', online: '0.00', ordinary: '30.00', confirmedPayments: 1 },
        history: [expect.objectContaining({ amount: '30.00' })],
        balance: { ...totals, eventExpenses: '2.35', amount: '62.49', amountAfterEventLiabilities: '62.49' },
      });
      await finances.updateExpense(f.event.id, expense.id, f.admin.account.id, { amount: '3.57' }, await expenseSnapshot(f.event.id, f.admin.account.id));
      expect((await ledger()).balance).toMatchObject({ ...totals, eventExpenses: '3.57', amount: '61.27' });
      await finances.removeExpense(f.event.id, expense.id, f.admin.account.id, await expenseSnapshot(f.event.id, f.admin.account.id));
      expect((await ledger()).balance).toMatchObject({ ...totals, eventExpenses: '0.00', amount: '64.84' });
    });

    it('T48 allocates a cash capture to inclusive Hebron year start and its refund to the next reporting year', async () => {
      const f = await registrationFixture({ nonMemberFee: '17.23' });
      const cash = await paidCash(f);
      const next = await paidCash(f);
      const years = [2024, 2025];
      const start = new Date('2023-12-31T22:00:00.000Z');
      const nextStart = new Date('2024-12-31T22:00:00.000Z');
      await prisma.payment.update({ where: { id: cash.payment.id }, data: { createdAt: start, confirmedAt: start } });
      await prisma.payment.update({ where: { id: next.payment.id }, data: { createdAt: nextStart, confirmedAt: nextStart } });
      await app.get(EventCancellationService).cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancelled');
      const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: cash.payment.id } });
      await app.get(EventRefundsService).confirmCashRefund(f.event.id, refund.id, f.admin.account.id);
      await prisma.eventRefund.update({ where: { id: refund.id }, data: { requestedAt: nextStart, completedAt: nextStart } });
      const token = await auth(f.admin.account.id);
      const [first, second] = await Promise.all(years.map(year => http().get(clubRoute(f.club.id))
        .query({ year }).set('Authorization', token).expect(200)));
      const basis = {
        realizedAmountsBasis: 'SELECTED_REPORTING_YEAR', outstandingLiabilitiesBasis: 'CURRENT_STATE',
        isHistoricalYearEndSnapshot: false, liabilitiesCheckedAt: expect.any(String),
        events: {
          realizedAmountsBasis: 'SELECTED_REPORTING_YEAR', outstandingAmountsBasis: 'CURRENT_STATE',
          outstandingAmountsCheckedAt: expect.any(String), pendingAmountBasis: 'OUTSTANDING_REGISTRATION_QUOTES',
          pendingAmountIsImmediatelyCollectible: false,
        },
      };
      expect(first.body).toMatchObject({
        ...basis, reportingYear: 2024,
        reportingPeriod: { year: 2024, timezone: 'Asia/Hebron', startsAt: start.toISOString(), endsAt: nextStart.toISOString() },
        balance: { eventGrossRevenue: '17.23', completedEventRefunds: '0.00', amount: '17.23', outstandingEventRefunds: '17.23',
          amountAfterEventLiabilities: '0.00',
          amountAfterEventLiabilitiesBasis: 'REPORTING_YEAR_BALANCE_MINUS_CURRENT_EVENT_LIABILITIES' },
      });
      expect(second.body).toMatchObject({
        ...basis, reportingYear: 2025,
        reportingPeriod: { year: 2025, startsAt: nextStart.toISOString() },
        balance: { eventGrossRevenue: '17.23', completedEventRefunds: '17.23', amount: '0.00', outstandingEventRefunds: '17.23',
          amountAfterEventLiabilities: '-17.23',
          amountAfterEventLiabilitiesBasis: 'REPORTING_YEAR_BALANCE_MINUS_CURRENT_EVENT_LIABILITIES' },
      });
    });

    it('T48 uses recorded expense time rather than event year or last-update time', async () => {
      const f = await registrationFixture();
      const boundary = new Date('2024-12-31T22:00:00.000Z');
      const end = new Date(boundary.getTime() - DAY_MS);
      await prisma.event.update({ where: { id: f.event.id }, data: {
        startsAt: new Date(end.getTime() - DAY_MS), endsAt: end, registrationDeadlineAt: new Date(end.getTime() - 2 * DAY_MS),
      } });
      const time = jest.spyOn(eventClock, 'getEventTransactionTime');
      try {
        time.mockResolvedValue(new Date(boundary.getTime() - 1));
        const before = await createExpense(f, '3.41');
        time.mockResolvedValue(boundary);
        await createExpense(f, '2.59');
        await finances.updateExpense(f.event.id, before.id, f.admin.account.id, { amount: '3.42' }, await expenseSnapshot(f.event.id, f.admin.account.id));
      } finally {
        time.mockRestore();
      }
      const token = await auth(f.admin.account.id);
      const ledger = async (year: number) => (await http().get(clubRoute(f.club.id)).query({ year }).set('Authorization', token).expect(200)).body.balance;
      expect(await ledger(2024)).toMatchObject({ eventExpenses: '3.42', amount: '-3.42' });
      expect(await ledger(2025)).toMatchObject({ eventExpenses: '2.59', amount: '-2.59' });
    });

    it('T48 attributes a verified online capture to provider occurrence when processing crosses the year boundary', async () => {
      const f = await registrationFixture({ nonMemberFee: '13.29' });
      const boundary = new Date('2024-12-31T22:00:00.000Z');
      const initiated = new Date(boundary.getTime() - 200);
      const occurredAt = new Date(boundary.getTime() - 1);
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(initiated);
      try {
        const attendee = await startOnline(f);
        const signed = await createEventProviderCallback(attendee.provider, attendee.payment.attemptId, 'SUCCEEDED', { occurredAt });
        time.mockResolvedValue(boundary);
        await attendee.callbacks.processSignedEvent(signed);
        expect(await prisma.payment.findUnique({ where: { id: attendee.payment.paymentId } })).toMatchObject({
          confirmedAt: boundary, status: 'CONFIRMED',
        });
      } finally {
        time.mockRestore();
      }
      const token = await auth(f.admin.account.id);
      const ledger = async (year: number) => (await http().get(clubRoute(f.club.id)).query({ year }).set('Authorization', token).expect(200)).body.balance;
      const prior = await ledger(2024);
      const current = await ledger(2025);
      expect({ prior: prior.eventGrossRevenue, current: current.eventGrossRevenue }).toEqual({ prior: '13.29', current: '0.00' });

      const payment = await prisma.payment.findFirstOrThrow({ where: { eventRegistration: { eventId: f.event.id } } });
      const registrationBefore = await prisma.eventRegistration.findUniqueOrThrow({ where: { id: payment.eventRegistrationId! } });
      expect(registrationBefore.confirmedAt).toEqual(boundary);
      await app.get(EventCancellationService).cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancelled');
      const refund = await prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: payment.id } });
      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(f.event.id, refund.id, f.admin.account.id);
      const active = await prisma.eventRefund.findUniqueOrThrow({ where: { id: refund.id } });
      const signed = app.get(SimulatedPaymentProvider).createSignedRefundEvent({
        operationId: active.currentOperationId!, providerRefundRef: active.providerRefundRef!, outcome: 'SUCCEEDED',
        amount: active.amount.toFixed(2), currency: active.currency, occurredAt: await clock(),
      });
      await app.get(EventRefundProviderEventsService).processSignedEvent(signed);
      const settled = await prisma.eventRefund.findUniqueOrThrow({ where: { id: refund.id } });
      expect(settled.status).toBe('COMPLETED');
      const settlementYear = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Hebron', year: 'numeric' }).format(settled.completedAt!));
      expect(settlementYear).toBeGreaterThan(2024);
      expect(await ledger(2024)).toMatchObject({ eventGrossRevenue: '13.29', completedEventRefunds: '0.00', outstandingEventRefunds: '0.00' });
      expect(await ledger(settlementYear)).toMatchObject({ eventGrossRevenue: '0.00', completedEventRefunds: '13.29', outstandingEventRefunds: '0.00' });
      expect(await prisma.payment.findUnique({ where: { id: payment.id } })).toMatchObject({
        confirmedAt: boundary, status: 'REFUNDED',
      });
      expect(await prisma.eventRegistration.findUnique({ where: { id: registrationBefore.id } })).toMatchObject({
        registeredAt: registrationBefore.registeredAt, confirmedAt: registrationBefore.confirmedAt,
      });
    });

    it('T49 reports an expired voluntary cash refund separately and preserves its capture', async () => {
      const f = await registrationFixture({ nonMemberFee: '16.19' });
      const cash = await paidCash(f);
      const withdrawals = app.get(EventWithdrawalsService);
      const withdrawal = await withdrawals.requestWithdrawal(cash.registration.id, cash.student.account.id);
      await withdrawals.decideWithdrawal(f.event.id, withdrawal.id, f.admin.account.id, 'APPROVE');
      const deadline = new Date((await clock()).getTime() - 1_000);
      await moveEventPaymentDeadline(f.event.id, deadline);
      expect(await app.get(EventWithdrawalExpirationService).expireEventWithdrawals(f.event.id)).toBe(1);
      expect(await read(f)).toMatchObject({
        grossRevenue: '16.19', expiredRefundAmount: '16.19', completedRefunds: '0.00', refundDue: '0.00',
        netRevenue: '16.19', netRevenueAfterLiabilities: '16.19',
      });
    });

    it('T49 retains actual cash history and liability across attendee-to-organizer conversion', async () => {
      const f = await registrationFixture({ nonMemberFee: '19.83' });
      const cash = await paidCash(f);
     await convertAttendeeThroughCollaboration(
  f,
  cash.student.student.id,
);
      await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
      expect(await prisma.eventRegistration.findUnique({ where: { id: cash.registration.id } })).toMatchObject({
        generation: 2, participationType: 'ORGANIZER',
      });
      expect(await read(f)).toMatchObject({
        grossRevenue: '19.83', refundDue: '19.83', netRevenueAfterLiabilities: '0.00', pendingAmount: '0.00',
      });
    });

    it('T49 pending amount is quoted while full and excludes expired or permanently invalidated attempts past the cutoff', async () => {
      const f = await registrationFixture({ capacity: 1, nonMemberFee: '24.71' });
      const inFlight = await startOnline(f);
      const unpaid = await createPendingCashAttendee(f.event.id);
      await paidCash(f);
      expect(await read(f)).toMatchObject({
        grossRevenue: '24.71', pendingAmount: '49.42',
        pendingAmountBasis: 'OUTSTANDING_REGISTRATION_QUOTES', pendingAmountIsImmediatelyCollectible: false,
      });
      const club = await http().get(clubRoute(f.club.id)).set('Authorization', await auth(f.admin.account.id)).expect(200);
      expect(club.body.balance).toMatchObject({ eventGrossRevenue: '24.71', amount: '24.71' });
      expect(await prisma.paymentAttempt.findUnique({ where: { id: inFlight.payment.attemptId } }))
        .toMatchObject({ eventInvalidationReason: 'CAPACITY_FILLED' });
      await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1_000));
      expect(await read(f)).toMatchObject({ grossRevenue: '24.71', pendingAmount: '0.00' });
      expect(await app.get(EventPaymentExpirationService).expireRegistration(unpaid.registration.id)).toBe(true);
      expect(await read(f)).toMatchObject({ grossRevenue: '24.71', pendingAmount: '0.00' });
    });

    it('T49 a frozen quote survives submission, then processing is counted only until the persisted revised grace', async () => {
      const f = await registrationFixture({ nonMemberFee: '23.67' });
      const attendee = await startOnline(f);
      const current = await readEvent(f.event.id);
      const deadline = new Date(current.registrationDeadlineAt!.getTime() - DAY_MS);
      const revisions = app.get(EventRevisionsService);
      const revision = await revisions.createDraft(f.event.id, f.admin.account.id, {
        baseRevision: current.revision, startsAt: current.startsAt!.toISOString(),
        endsAt: current.endsAt?.toISOString() ?? null, registrationDeadlineAt: deadline.toISOString(),
        deliveryMode: current.deliveryMode!, location: 'Revised room', capacity: current.capacity,
        issuesCertificate: current.issuesCertificate, collaboratingClubIds: [],
      });
      await revisions.submitRevision(f.event.id, revision.id, f.admin.account.id);
      expect(await read(f)).toMatchObject({ grossRevenue: '0.00', pendingAmount: '23.67' });
      await revisions.decideRevision(f.event.id, revision.id, f.reviewer.account.id, 'APPROVE');
      await revisions.decideRevision(f.event.id, revision.id, f.admin.deanship.id, 'APPROVE');

      const attempt = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id: attendee.payment.attemptId } });
      expect(attempt.eventEffectiveDeadlineAt).toEqual(deadline);
      const grace = attempt.eventEffectiveGraceEndsAt!.getTime();
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(new Date(grace - 1));
      try {
        expect(await read(f)).toMatchObject({ grossRevenue: '0.00', pendingAmount: '23.67' });
        time.mockResolvedValue(new Date(grace));
        expect(await read(f)).toMatchObject({ grossRevenue: '0.00', pendingAmount: '0.00' });
        expect(await app.get(EventPaymentExpirationService).expireRegistration(attendee.registration.id)).toBe(true);
        expect(await prisma.eventRegistration.findUnique({ where: { id: attendee.registration.id } }))
          .toMatchObject({ status: 'EXPIRED' });
        expect(await read(f)).toMatchObject({ grossRevenue: '0.00', pendingAmount: '0.00' });
      } finally {
        time.mockRestore();
      }
    });

    it('T51 candidate-only collaborators cannot read event finances before publication', async () => {
      const f = await registrationFixture();
      const club = await createClub();
      const admin = await createAdmin(club.id);
      await prisma.club.update({ where: { id: club.id }, data: { supervisorId: f.reviewer.supervisor.id } });
      const current = await readEvent(f.event.id);
      const revisions = app.get(EventRevisionsService);
      const candidate = await revisions.createDraft(f.event.id, f.admin.account.id, {
        baseRevision: current.revision, startsAt: current.startsAt!.toISOString(),
        endsAt: current.endsAt?.toISOString() ?? null, registrationDeadlineAt: current.registrationDeadlineAt!.toISOString(),
        deliveryMode: current.deliveryMode!, location: 'Candidate-only room', capacity: current.capacity,
        issuesCertificate: current.issuesCertificate, collaboratingClubIds: [club.id],
      });
      await revisions.submitRevision(f.event.id, candidate.id, f.admin.account.id);
      await revisions.decideCollaboration(f.event.id, candidate.id, club.id, admin.account.id, 'ACCEPT');
      expect(await prisma.eventRevision.findUnique({ where: { id: candidate.id } })).toMatchObject({ state: 'PENDING_APPROVAL' });
      const token = await auth(admin.account.id);
      await http().get(`/events/${f.event.id}/finances`).set('Authorization', token).expect(403);
      await http().get(`/events/${f.event.id}/expenses`).set('Authorization', token).expect(403);
    });

    it.each(['cash', 'online'] as const)(
      'T51 confirmed %s refunds settle after expense filing and cutoff without altering expenses',
      async method => {
        const f = await registrationFixture({ nonMemberFee: '21.37' });
        let attendee;
        let paymentId: string;
        if (method === 'cash') {
          const paid = await paidCash(f);
          attendee = paid.student;
          paymentId = paid.payment.id;
        } else {
          const pending = await startOnline(f);
          await pending.callbacks.processSignedEvent(await pending.sign('SUCCEEDED'));
          attendee = pending.student;
          paymentId = pending.payment.paymentId;
        }
       await convertAttendeeThroughCollaboration(
  f,
  attendee.student.id,
);
        await eventPaymentsService().getPendingCashPayments(f.admin.account.id, f.event.id);
        const readRefund = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId } });
        let refund = await readRefund();
        expect(refund).toMatchObject({ reason: 'ORGANIZER_CONVERSION', status: 'REQUIRED' });

        const end = await setEventEnd(f, -DAY_MS);
        await createExpense(f, '2.13');
        await finances.fileExpenses(f.event.id, f.admin.account.id, await expenseSnapshot(f.event.id, f.admin.account.id));
        const filed = await readEvent(f.event.id);
        const evidence = await prisma.eventExpense.findMany({ where: { eventId: f.event.id } });
        expect(await read(f)).toMatchObject({ expenses: '2.13', refundDue: '21.37', expenseWindow: { state: 'FILED' } });

        let settle: () => Promise<void> = async () => { await app.get(EventRefundsService).confirmCashRefund(f.event.id, refund.id, f.admin.account.id); };
        if (method === 'online') {
          const service = app.get(EventOnlineRefundsService);
          await service.initiateOrRetryRefund(f.event.id, refund.id, f.admin.account.id);
          refund = await readRefund();
          expect(await read(f)).toMatchObject({ refundDue: '21.37', completedRefunds: '0.00' });
          const provider = app.get(SimulatedPaymentProvider);
          const callbacks = app.get(EventRefundProviderEventsService);
          const sign = async (outcome: 'FAILED' | 'SUCCEEDED') => provider.createSignedRefundEvent({
            operationId: refund.currentOperationId!, providerRefundRef: refund.providerRefundRef!,
            outcome, amount: refund.amount.toFixed(2), currency: refund.currency, occurredAt: await clock(),
          });
          await callbacks.processSignedEvent(await sign('FAILED'));
          expect(await readRefund()).toMatchObject({ status: 'FAILED' });
          expect(await read(f)).toMatchObject({ refundDue: '21.37', completedRefunds: '0.00' });
          await service.initiateOrRetryRefund(f.event.id, refund.id, f.admin.account.id);
          refund = await readRefund();
          const success = await sign('SUCCEEDED');
          settle = async () => { await callbacks.processSignedEvent(success); };
        }
        const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(new Date(end.getTime() + 8 * DAY_MS));
        try {
          await settle();
          expect(await readRefund()).toMatchObject({ status: 'COMPLETED' });
          expect(await read(f)).toMatchObject({
            grossRevenue: '21.37', completedRefunds: '21.37', refundDue: '0.00', expenses: '2.13',
            netRevenue: '0.00', netContribution: '-2.13', expenseWindow: { state: 'FILED', canManageExpenses: false },
          });
        } finally {
          time.mockRestore();
        }
        expect(await readEvent(f.event.id)).toEqual(filed);
        expect(await prisma.eventExpense.findMany({ where: { eventId: f.event.id } })).toEqual(evidence);
      },
    );

    it('T48 uses confirmation time when a historical confirmed online payment lacks provider occurrence', async () => {
      const f = await registrationFixture({ nonMemberFee: '18.61' });
      const boundary = new Date('2024-12-31T22:00:00.000Z');
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(new Date(boundary.getTime() - 200));
      try {
        const attendee = await startOnline(f);
        const occurredAt = new Date(boundary.getTime() - 1);
        const signed = await createEventProviderCallback(attendee.provider, attendee.payment.attemptId, 'SUCCEEDED', { occurredAt });
        time.mockResolvedValue(boundary);
        await attendee.callbacks.processSignedEvent(signed);
        // Model legacy evidence missing on an otherwise legitimately captured payment.
        await prisma.paymentAttempt.update({ where: { id: attendee.payment.attemptId }, data: { providerEventAt: null } });
      } finally {
        time.mockRestore();
      }
      const token = await auth(f.admin.account.id);
      const ledger = async (year: number) => (await http().get(clubRoute(f.club.id)).query({ year }).set('Authorization', token).expect(200)).body.balance;
      expect(await ledger(2024)).toMatchObject({ eventGrossRevenue: '0.00' });
      expect(await ledger(2025)).toMatchObject({ eventGrossRevenue: '18.61' });
    });

    it.each(['wrong generation', 'wrong amount', 'initiation at effective cutoff'] as const)(
      'T49 indexed pending lookup excludes %s and does not share entitlement with another registration',
      async evidence => {
        const f = await registrationFixture({ nonMemberFee: '12.47' });
        const attendee = await startOnline(f);
        const other = await createStudent();
        await registrationService().register(f.event.id, other.account.id);
        const attempt = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id: attendee.payment.attemptId } });
        const cutoff = new Date(attempt.initiatedAt.getTime() + 5 * 60_000);
        await moveEventPaymentDeadline(f.event.id, cutoff);
        const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(new Date(cutoff.getTime() + 1));
        try {
          expect(await read(f)).toMatchObject({ grossRevenue: '0.00', pendingAmount: '12.47' });
          if (evidence === 'wrong generation') {
            await prisma.eventRegistration.update({
              where: { id: attendee.registration.id }, data: { generation: { increment: 1 } },
            });
          } else if (evidence === 'wrong amount') {
            await prisma.payment.update({ where: { id: attendee.payment.paymentId }, data: { amount: '12.46' } });
          } else {
            await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: {
              eventEffectiveDeadlineAt: attempt.initiatedAt,
              eventEffectiveGraceEndsAt: new Date(attempt.initiatedAt.getTime() + 30 * 60_000),
            } });
          }
          expect(await read(f)).toMatchObject({ grossRevenue: '0.00', pendingAmount: '0.00' });
        } finally {
          time.mockRestore();
        }
      },
    );

  });

  describe('Sprint 9F consolidated - material revisions and exceptional refunds', () => {
    let app: INestApplication;
    let revisions: EventRevisionsService;
    let withdrawals: EventWithdrawalsService;
    let refunds: EventRefundsService;
    let cancellations: EventCancellationService;
    const http = () => request(app.getHttpServer());
    const clock = async () => (await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0].now;
    const event = (id: string) => prisma.event.findUniqueOrThrow({ where: { id } });
    const revision = (id: string) => prisma.eventRevision.findUniqueOrThrow({ where: { id } });
    const state = (id: string) => prisma.eventRegistration.findUniqueOrThrow({
      where: { id },
      include: { history: { orderBy: { id: 'asc' } }, invitations: true,
        payments: { orderBy: { id: 'asc' }, include: { attempts: true } }, refunds: true, withdrawalRequests: true },
    });

    beforeAll(async () => {
      const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = trackTestDatabaseResource(module.createNestApplication({ logger: false }), application => application.close());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();
      revisions = app.get(EventRevisionsService);
      withdrawals = app.get(EventWithdrawalsService);
      refunds = app.get(EventRefundsService);
      cancellations = app.get(EventCancellationService);
    });

    afterAll(async () => { await closeTestDatabaseResource(app); });

    async function auth(id: string, role = 'STUDENT') {
      const token = await new JwtService().signAsync({ sub: id, role, purpose: 'access' }, {
        secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '5m',
      });
      return `Bearer ${token}`;
    }

    type Fixture = Awaited<ReturnType<typeof registrationFixture>>;

    async function dto(f: Fixture) {
      const current = await event(f.event.id);
      return {
        baseRevision: current.revision, startsAt: current.startsAt!.toISOString(),
        endsAt: current.endsAt?.toISOString() ?? null,
        registrationDeadlineAt: current.registrationDeadlineAt?.toISOString() ?? null,
        deliveryMode: current.deliveryMode!, location: current.deliveryMode === 'ONLINE' ? null : 'Revised venue',
        capacity: current.capacity, issuesCertificate: current.issuesCertificate,
        collaboratingClubIds: [] as string[],
      };
    }

    async function draft(f: Fixture, overrides: Partial<Awaited<ReturnType<typeof dto>>> = {}) {
      return revisions.createDraft(f.event.id, f.admin.account.id, { ...await dto(f), ...overrides });
    }

    const submit = (f: Fixture, id: string) => revisions.submitRevision(f.event.id, id, f.admin.account.id);
    const approveSupervisor = (f: Fixture, id: string) => revisions.decideRevision(f.event.id, id, f.reviewer.account.id, 'APPROVE');
    const approveDeanship = (f: Fixture, id: string) => revisions.decideRevision(f.event.id, id, f.admin.deanship.id, 'APPROVE');

    async function publish(f: Fixture, overrides: Partial<Awaited<ReturnType<typeof dto>>> = {}) {
      const candidate = await draft(f, overrides);
      expect(await submit(f, candidate.id)).toMatchObject({ state: 'PENDING_APPROVAL' });
      await approveSupervisor(f, candidate.id);
      await approveDeanship(f, candidate.id);
      expect(await revision(candidate.id)).toMatchObject({ state: 'APPLIED' });
      return candidate;
    }

    async function cashPaid(f: Fixture) {
      const attendee = await createPendingCashAttendee(f.event.id);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id);
      return attendee;
    }

    async function online(f: Fixture, captured = false) {
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const services = eventOnlinePaymentServices();
      const payment = await services.online.initiateOnlinePayment(student.account.id, registration.id);
      const success = () => createEventProviderCallback(services.provider, payment.attemptId, 'SUCCEEDED');
      if (captured) await services.callbacks.processSignedEvent(await success());
      return { student, registration, payment, success, ...services };
    }

    async function collaboration(f: Fixture, supervisorId?: string) {
      const club = await createClub();
      const admin = await createAdmin(club.id);
      if (supervisorId) await prisma.club.update({ where: { id: club.id }, data: { supervisorId } });
      else await createSupervisor([club.id]);
      const row = await prisma.eventClub.create({ data: {
        eventId: f.event.id, clubId: club.id, status: 'ACCEPTED',
        acceptedRevision: (await event(f.event.id)).revision, invitedByAccountId: f.admin.account.id,
        respondedByAccountId: admin.account.id, respondedAt: await clock(),
      } });
      return { club, admin, row };
    }

    const exceptional = (id: string, actor: string) => withdrawals.requestMaterialChangeWithdrawal(id, actor, 'Changed venue');

    async function invite(f: Fixture, registrationId: string) {
      return prisma.eventInvitation.findFirstOrThrow({ where: {
        eventId: f.event.id, registrationId, generation: 1, kind: 'QR', revokedAt: null,
      } });
    }

    it('A minor edit HTTP preserves approval revision, rejects invalid or stale writes and obeys freeze', async () => {
      const f = await registrationFixture();
      const outsider = await createStudent();
      const path = `/events/${f.event.id}/minor`;
      const admin = await auth(f.admin.account.id);
      const before = await event(f.event.id);
      const expected = { expectedRevision: before.revision, expectedUpdatedAt: before.updatedAt.toISOString() };
      await http().patch(path).send({ ...expected, title: 'Change' }).expect(401);
      await http().patch(path).set('Authorization', await auth(outsider.account.id)).send({ ...expected, title: 'Change' }).expect(403);
      for (const changes of [
        { title: '   ' }, { title: 'x'.repeat(256) }, { description: 10 }, { imageUrl: 10 },
        { memberFee: '0.00' }, { eligibility: 'ALL_STUDENTS' }, { capacity: 2 },
      ]) await http().patch(path).set('Authorization', admin).send({ ...expected, ...changes }).expect(400);
      await http().patch(path).set('Authorization', admin)
        .send({ ...expected, title: 'Corrected title', description: 'Corrected description', imageUrl: null }).expect(200);
      const changed = await event(f.event.id);
      expect(changed).toMatchObject({ title: 'Corrected title', description: 'Corrected description',
        revision: before.revision, approvalRound: before.approvalRound, memberFee: before.memberFee });
      await http().patch(path).set('Authorization', admin).send({ ...expected, title: 'Stale' }).expect(409);
      await http().patch(path).set('Authorization', admin)
        .send({ ...expected, expectedRevision: before.revision + 1, expectedUpdatedAt: changed.updatedAt.toISOString(), title: 'Wrong revision' }).expect(409);
      const candidate = await draft(f);
      await submit(f, candidate.id);
      const frozen = await event(f.event.id);
      await http().patch(path).set('Authorization', admin)
        .send({ expectedRevision: frozen.revision, expectedUpdatedAt: frozen.updatedAt.toISOString(), title: 'Frozen edit' }).expect(409);
      expect(await event(f.event.id)).toEqual(frozen);
    });

    it('B candidate creation is isolated, validated, capacity bounded and undiscoverable to outsiders', async () => {
      const f = await registrationFixture();
      const collaborator = await collaboration(f);
      await cashPaid(f);
      await cashPaid(f);
      const outsider = await createStudent();
      const actor = await auth(f.admin.account.id);
      const other = await auth(outsider.account.id);
      const path = `/events/${f.event.id}/revisions`;
      const input = { ...await dto(f), collaboratingClubIds: [collaborator.club.id] };
      await http().post(path).set('Authorization', other).send(input).expect(403);
      await http().post(path).set('Authorization', actor).send({ ...input, memberFee: '0.00' }).expect(400);
      await http().post(path).set('Authorization', actor).send({ ...input, startsAt: 'nonsense' }).expect(400);
      await expect(draft(f, { capacity: 1 })).rejects.toBeInstanceOf(ConflictException);
      await expect(draft(f, { collaboratingClubIds: [f.club.id] })).rejects.toBeInstanceOf(BadRequestException);
      const before = await event(f.event.id);
      const created = await http().post(path).set('Authorization', actor).send(input).expect(201);
      const id = created.body.id as string;
      expect(created.body).toMatchObject({ state: 'DRAFT', baseRevision: before.revision });
      expect(await event(f.event.id)).toEqual(before);
      expect(await prisma.eventClub.findUnique({ where: { id: collaborator.row.id } })).toEqual(collaborator.row);
      await expect(draft(f)).rejects.toBeInstanceOf(ConflictException);
      await http().put(`${path}/${id}`).set('Authorization', actor).send({ ...input, eligibility: 'ALL_STUDENTS' }).expect(400);
      await http().get(`${path}/${id}`).set('Authorization', other).expect(403);
      const collaboratorAuth = await auth(collaborator.admin.account.id);
      await http().put(`${path}/${id}`).set('Authorization', actor).send({ ...input, location: 'Updated draft venue' }).expect(200);
      expect(await event(f.event.id)).toEqual(before);
      const active = await http().get(`${path}/active`).set('Authorization', collaboratorAuth).expect(200);
      expect(active.body.activeRevision).toBeNull();
      const list = await http().get(path).set('Authorization', collaboratorAuth).query({ page: 1, limit: 1 }).expect(200);
      expect(list.body).toMatchObject({ total: 0, items: [] });
      const organizerList = await http().get(path).set('Authorization', actor).query({ page: 1, limit: 1 }).expect(200);
      expect(organizerList.body).toMatchObject({ total: 1, items: [{ id }] });
      await submit(f, id);
      await expect(revisions.updateDraft(f.event.id, id, f.admin.account.id, input)).rejects.toBeInstanceOf(ConflictException);
    });

    it('C freeze blocks new registration and collection, while legitimate cash and in-flight capture reconcile', async () => {
      const f = await registrationFixture();
      const pending = await createPendingCashAttendee(f.event.id);
      const active = await online(f);
      const fresh = await createStudent();
      const unpaid = await registrationService().register(f.event.id, fresh.account.id);
      const candidate = await draft(f);
      await submit(f, candidate.id);
      const frozen = await event(f.event.id);
      expect(frozen).toMatchObject({ status: 'PUBLISHED', registrationFrozenAt: expect.any(Date), revision: 1 });
      await expect(registrationService().register(f.event.id, (await createStudent()).account.id)).rejects.toBeInstanceOf(ConflictException);
      await expect(eventPaymentsService().selectCashPayment(fresh.account.id, unpaid.id)).rejects.toBeInstanceOf(ConflictException);
      await expect(active.online.initiateOnlinePayment(fresh.account.id, unpaid.id)).rejects.toBeInstanceOf(ConflictException);
      await expect(eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, pending.payment.id))
        .rejects.toBeInstanceOf(ConflictException);
      await eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, pending.payment.id, true);
      expect(await state(pending.registration.id)).toMatchObject({
        status: 'PENDING_PAYMENT', payments: [{ status: 'REFUND_REQUIRED' }],
        refunds: [{ status: 'REQUIRED', paymentId: pending.payment.id }],
      });
      await active.callbacks.processSignedEvent(await active.success());
      expect(await state(active.registration.id)).toMatchObject({
        status: 'CONFIRMED', registeredRevision: 1, payments: [{ status: 'CONFIRMED' }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await revisions.withdrawRevision(f.event.id, candidate.id, f.admin.account.id);
      expect(await revision(candidate.id)).toMatchObject({ state: 'SUPERSEDED' });
      expect(await event(f.event.id)).toMatchObject({ registrationFrozenAt: null, revision: 1 });
    });

    it.each(['ACCEPT', 'DECLINE'] as const)('C requires revision-specific collaboration consent and records %s idempotently', async decision => {
      const f = await registrationFixture();
      const collaborator = await collaboration(f, f.reviewer.supervisor.id);
      const active = await draft(f, { collaboratingClubIds: [collaborator.club.id] });
      const original = await event(f.event.id);
      expect(await submit(f, active.id)).toMatchObject({ state: 'AWAITING_COLLABORATORS' });
      await expect(revisions.decideCollaboration(f.event.id, active.id, collaborator.club.id, f.admin.account.id, decision))
        .rejects.toBeInstanceOf(ForbiddenException);
      const path = `/events/${f.event.id}/revisions/${active.id}/clubs/${collaborator.club.id}/decision`;
      const token = await auth(collaborator.admin.account.id);
      await http().patch(path).set('Authorization', token).send({ decision: 'INVITE' }).expect(400);
      await http().patch(path).set('Authorization', token).send({ decision, note: 'Original consent evidence' }).expect(200);
      const row = () => prisma.eventRevisionCollaborator.findFirstOrThrow({ where: { revisionId: active.id, clubId: collaborator.club.id } });
      const recorded = await row();
      await http().patch(path).set('Authorization', token).send({ decision, note: 'Replay should not replace' }).expect(200);
      expect(await row()).toEqual(recorded);
      if (decision === 'ACCEPT') {
        const approvals = await prisma.eventApproval.findMany({ where: { eventRevisionId: active.id } });
        expect(approvals.map(row => row.reviewerType).sort()).toEqual(['DEANSHIP', 'SUPERVISOR']);
        expect(approvals.find(row => row.reviewerType === 'SUPERVISOR')).toMatchObject({ reviewerAccountId: f.reviewer.account.id });
      }
      expect(await prisma.eventClub.findUnique({ where: { id: collaborator.row.id } })).toEqual(collaborator.row);
      expect(await revision(active.id)).toMatchObject({ state: decision === 'ACCEPT' ? 'PENDING_APPROVAL' : 'REJECTED' });
      expect(await event(f.event.id)).toMatchObject({
        status: 'PUBLISHED', revision: original.revision, location: original.location,
        registrationFrozenAt: decision === 'ACCEPT' ? expect.any(Date) : null,
      });
    });

    it('D parallel staff approval publishes atomically, preserves quotes and isolates original approvals', async () => {
      const f = await registrationFixture();
      const attendee = await cashPaid(f);
      const invitation = await invite(f, attendee.registration.id);
      const frozenQuote = await state(attendee.registration.id);
      const candidate = await draft(f, { issuesCertificate: false });
      await submit(f, candidate.id);
      expect(await event(f.event.id)).toMatchObject({ status: 'PUBLISHED', revision: 1 });
      const approvals = await prisma.eventApproval.findMany({ where: { eventRevisionId: candidate.id } });
      expect(approvals.map(row => row.reviewerType).sort((a, b) => a.localeCompare(b))).toEqual(['DEANSHIP', 'SUPERVISOR']);
      expect(approvals.every(row => JSON.stringify(row.proposalSnapshot) === JSON.stringify(candidate.snapshot))).toBe(true);
      const supervisor = await auth(f.reviewer.account.id, 'SUPERVISOR');
      const inbox = await http().get('/approvals/pending').set('Authorization', supervisor).expect(200);
      expect(inbox.text).not.toContain(f.event.id);
      const original = await http().get(`/events/${f.event.id}/approvals`).set('Authorization', supervisor).expect(200);
      const initialReview = await prisma.eventApproval.findFirstOrThrow({ where: {
        eventId: f.event.id, eventRevisionId: null, reviewerAccountId: f.reviewer.account.id,
      } });
      expect(original.text).toContain(initialReview.id);
      expect(original.text).not.toContain(candidate.id);
      await expect(f.approvals.decide(f.event.id, f.admin.deanship.id,
        { expectedRevision: candidate.proposedRevision, expectedRound: approvals[0].round }, 'APPROVED'))
        .rejects.toBeInstanceOf(ConflictException);
      await Promise.all([approveSupervisor(f, candidate.id), approveDeanship(f, candidate.id)]);
      expect(await revision(candidate.id)).toMatchObject({ state: 'APPLIED' });
      const published = await event(f.event.id);
      expect(published).toMatchObject({
        status: 'PUBLISHED', revision: candidate.proposedRevision, location: 'Revised venue', registrationFrozenAt: null,
      });
      const after = await state(attendee.registration.id);
      expect(after).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', registeredRevision: 1,
        amountDue: frozenQuote.amountDue, eligibilitySnapshot: frozenQuote.eligibilitySnapshot });
      expect(after.payments).toEqual(frozenQuote.payments);
      expect(await prisma.eventInvitation.findUnique({ where: { id: invitation.id } })).toMatchObject({ revokedAt: expect.any(Date) });
      await expect(revisions.withdrawRevision(f.event.id, candidate.id, f.admin.account.id)).rejects.toBeInstanceOf(ConflictException);
      const read = await revisions.findRevision(f.event.id, candidate.id, f.admin.deanship.id);
      expect(JSON.stringify(read)).toContain(candidate.id);
    });

    it('D stale and disabled supervisors cannot publish and refreshed reviewers can finish', async () => {
      const f = await registrationFixture();
      const candidate = await draft(f);
      await submit(f, candidate.id);
      const replacement = await createSupervisor([f.club.id]);
      await expect(approveSupervisor(f, candidate.id)).rejects.toBeInstanceOf(ForbiddenException);
      await prisma.account.update({ where: { id: replacement.account.id }, data: { status: 'DISABLED' } });
      await expect(revisions.decideRevision(f.event.id, candidate.id, replacement.account.id, 'APPROVE'))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(await event(f.event.id)).toMatchObject({ revision: 1, status: 'PUBLISHED' });
      await prisma.account.update({ where: { id: replacement.account.id }, data: { status: 'ACTIVE' } });
      await expect(revisions.decideRevision(f.event.id, candidate.id, replacement.account.id, 'APPROVE'))
        .rejects.toMatchObject({ response: { code: 'EVENT_REVIEWERS_CHANGED' } });
      await revisions.withdrawRevision(f.event.id, candidate.id, f.admin.account.id);
      expect(await revision(candidate.id)).toMatchObject({ state: 'SUPERSEDED' });
      expect(await event(f.event.id)).toMatchObject({ registrationFrozenAt: null });
      const fresh = await draft(f);
      await submit(f, fresh.id);
      await revisions.decideRevision(f.event.id, fresh.id, replacement.account.id, 'APPROVE');
      await approveDeanship(f, fresh.id);
      expect(await revision(fresh.id)).toMatchObject({ state: 'APPLIED' });
    });

    it('D rejects changed approval snapshots and preserves approved event state', async () => {
      const f = await registrationFixture();
      const candidate = await draft(f);
      await submit(f, candidate.id);
      const before = await event(f.event.id);
      const approval = await prisma.eventApproval.findFirstOrThrow({ where: { eventRevisionId: candidate.id } });
      await prisma.eventApproval.update({ where: { id: approval.id }, data: { proposalSnapshot: { title: 'Corrupted snapshot' } } });
      await expect(approveDeanship(f, candidate.id)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'EVENT_REVISION_APPROVAL_SNAPSHOT_MISMATCH' }),
      });
      expect(await event(f.event.id)).toEqual(before);
      expect(await revision(candidate.id)).toMatchObject({ state: 'PENDING_APPROVAL' });
    });

    it('E free confirmed attendee withdraws exceptionally after the ordinary cutoff and before revised start', async () => {
      const f = await registrationFixture({ isFree: true });
      const attendee = await createStudent();
      const registration = await registrationService().register(f.event.id, attendee.account.id);
      const invitation = await invite(f, registration.id);
      await expect(exceptional(registration.id, attendee.account.id)).rejects.toBeInstanceOf(ConflictException);
      const candidate = await publish(f);
      const lateRegistrant = await createStudent();
      const late = await registrationService().register(f.event.id, lateRegistrant.account.id);
      await expect(exceptional(late.id, lateRegistrant.account.id)).rejects.toBeInstanceOf(ConflictException);
      await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1000));
      const token = await auth(attendee.account.id);
      const details = await http().get(`/event-registrations/${registration.id}`).set('Authorization', token).expect(200);
      expect(details.body).toMatchObject({ canRequestMaterialChangeWithdrawal: true });
      const path = `/event-registrations/${registration.id}/material-change-withdrawal`;
      await http().post(path).set('Authorization', token).send({ revisionId: randomUUID() }).expect(400);
      await http().post(path).set('Authorization', token).send({ reason: 'Cannot attend revised event' }).expect(201);
      const after = await state(registration.id);
      expect(after).toMatchObject({ status: 'CANCELLED', endReason: 'MATERIAL_CHANGE_WITHDRAWAL', refunds: [],
        withdrawalRequests: [{ kind: 'MATERIAL_CHANGE', status: 'COMPLETED', revisionId: candidate.id }],
      });
      expect(after.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
      expect(await prisma.eventInvitation.findUnique({ where: { id: invitation.id } })).toMatchObject({ revokedAt: expect.any(Date) });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it('E rejects exceptional withdrawal without original revision evidence and at revised start', async () => {
      const f = await registrationFixture({ isFree: true });
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      await publish(f);
      await prisma.eventRegistration.update({ where: { id: registration.id }, data: { registeredRevision: null } });
      const missing = await state(registration.id);
      await expect(exceptional(registration.id, student.account.id)).rejects.toBeInstanceOf(ConflictException);
      expect(await state(registration.id)).toEqual(missing);
      await prisma.eventRegistration.update({ where: { id: registration.id }, data: { registeredRevision: 1 } });
      const start = (await event(f.event.id)).startsAt!;
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(start);
      try {
        await expect(exceptional(registration.id, student.account.id)).rejects.toBeInstanceOf(ConflictException);
      } finally {
        time.mockRestore();
      }
      expect(await state(registration.id)).toMatchObject({ status: 'CONFIRMED', withdrawalRequests: [] });
    });

    it.each(['REQUESTED', 'APPROVED', 'EXPIRED'] as const)('E/F recovers voluntary cash evidence in %s and settles exceptional repayment after start', async prior => {
      const f = await registrationFixture();
      const attendee = await cashPaid(f);
      const { registration, student, payment } = attendee;
      await invite(f, registration.id);
      const voluntary = await withdrawals.requestWithdrawal(registration.id, student.account.id);
      if (prior !== 'REQUESTED') {
        await withdrawals.decideWithdrawal(f.event.id, voluntary.id, f.admin.account.id, 'APPROVE');
      }
      const candidate = await publish(f);
      await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1000));
      if (prior === 'EXPIRED') {
        expect(await app.get(EventWithdrawalExpirationService).expireEventWithdrawals(f.event.id)).toBe(1);
      }
      const before = await state(registration.id);
      await Promise.all([exceptional(registration.id, student.account.id), exceptional(registration.id, student.account.id)]);
      const due = await state(registration.id);
      expect(due).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', refunds: [
        { paymentId: payment.id, reason: 'MATERIAL_CHANGE', status: 'REQUIRED', generation: 1,
          amount: before.payments[0].amount, currency: before.payments[0].currency, completedAt: null },
      ] });
      const claims = due.withdrawalRequests.filter(row => row.kind === 'MATERIAL_CHANGE');
      expect(claims).toEqual([expect.objectContaining({ status: 'APPROVED', revisionId: candidate.id, decidedById: attendee.student.account.id, requestedById: attendee.student.account.id, decidedAt: expect.any(Date) })]);
      if (before.refunds.length) expect(due.refunds[0].id).toBe(before.refunds[0].id);
      expect(due.withdrawalRequests.find(row => row.id === voluntary.id)?.status).toBe(prior === 'EXPIRED' ? 'EXPIRED' : 'SUPERSEDED');
      expect(due.payments).toEqual(before.payments);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      await expect(withdrawals.decideWithdrawal(f.event.id, claims[0].id, f.admin.account.id, 'DECLINE')).rejects.toBeInstanceOf(ConflictException);
      const outsider = await createStudent();
      await expect(refunds.confirmCashRefund(f.event.id, due.refunds[0].id, outsider.account.id)).rejects.toBeInstanceOf(ForbiddenException);
      if (prior === 'REQUESTED') {
        const collaborator = await collaboration(f);
        await expect(refunds.confirmCashRefund(f.event.id, due.refunds[0].id, collaborator.admin.account.id))
          .rejects.toBeInstanceOf(ForbiddenException);
        const refund = due.refunds[0];
        await prisma.eventRefund.update({ where: { id: refund.id }, data: { amount: '0.01' } });
        try {
          const listing = await refunds.listRefunds(f.event.id, f.admin.account.id, { page: 1, limit: 10 });
          expect(listing.refunds).toEqual([expect.objectContaining({ id: refund.id, canConfirmCash: false })]);
          await expect(refunds.confirmCashRefund(f.event.id, refund.id, f.admin.account.id)).rejects.toBeInstanceOf(ConflictException);
          expect(await state(registration.id)).toMatchObject({ status: 'CONFIRMED', refunds: [{ status: 'REQUIRED' }] });
        } finally {
          await prisma.eventRefund.update({ where: { id: refund.id }, data: { amount: refund.amount } });
        }
      }
      const start = (await event(f.event.id)).startsAt!;
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(new Date(start.getTime() + 1000));
      try {
        const listing = await refunds.listRefunds(f.event.id, f.admin.account.id, { page: 1, limit: 10 });
        expect(listing.refunds).toEqual([expect.objectContaining({ id: due.refunds[0].id, canConfirmCash: true })]);
        const settled = await refunds.confirmCashRefund(f.event.id, due.refunds[0].id, f.admin.account.id);
        expect(await refunds.confirmCashRefund(f.event.id, due.refunds[0].id, f.admin.account.id))
          .toMatchObject({ alreadyCompleted: true, completedAt: settled.completedAt, completedById: settled.completedById });
      } finally { time.mockRestore(); }
      const done = await state(registration.id);
      expect(done).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', endReason: 'MATERIAL_CHANGE_WITHDRAWAL',
        refunds: [{ status: 'COMPLETED', completedById: f.admin.account.id }], payments: [{ status: 'REFUNDED' }],
      });
      expect(done.withdrawalRequests.find(row => row.id === claims[0].id)?.status).toBe('COMPLETED');
      expect(done.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
      expect(done.invitations).toEqual([expect.objectContaining({ revokedAt: expect.any(Date) })]);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    async function outcome(refund: { providerRefundRef: string | null; currentOperationId: string | null;
      amount: { toFixed(digits: number): string }; currency: string }, result: 'FAILED' | 'SUCCEEDED' | 'UNKNOWN') {
      if (!refund.currentOperationId || !refund.providerRefundRef) throw new Error('Expected refund initiation');
      const signed = app.get(SimulatedPaymentProvider).createSignedRefundEvent({
        providerRefundRef: refund.providerRefundRef, operationId: refund.currentOperationId,
        amount: refund.amount.toFixed(2), currency: refund.currency, occurredAt: await clock(), outcome: result,
      });
      return app.get(EventRefundProviderEventsService).processSignedEvent(signed);
    }

    it.each(['MATERIAL_CHANGE', 'EVENT_CANCELLED'] as const)(
      'G system recovery initiates %s refund without an effective administrator',
      async reason => {
        const f = await registrationFixture();
        const attendee = await online(f, true);
        if (reason === 'MATERIAL_CHANGE') {
          await publish(f);
        } else {
          await cancellations.cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancelled');
        }
        await prisma.clubAdminAssignment.update({ where: { id: f.admin.assignment.id }, data: {
          revokedAt: await clock(), revokedById: f.admin.deanship.id,
        } });
        if (reason === 'MATERIAL_CHANGE') await exceptional(attendee.registration.id, attendee.student.account.id);
        const read = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
        let due = await read();
        expect(due.reason).toBe(reason);
        const refundService = app.get(EventOnlineRefundsService);
        await expect(refundService.initiateOrRetryRefund(f.event.id, due.id, f.admin.account.id)).rejects.toBeInstanceOf(ForbiddenException);
        const modulePrisma = app.get(PrismaService);
        const findMany = modulePrisma.eventRefund.findMany.bind(modulePrisma.eventRefund);
        // Scope polling without replacing the actual SQL query, transaction or provider.
        const scoped = jest.spyOn(modulePrisma.eventRefund, 'findMany').mockImplementation(args =>
          findMany({ ...args, where: { AND: [args?.where ?? {}, { id: due.id }] } }),
        );
        try {
          const worker = new EventOnlineRefundsService(modulePrisma, app.get(ConfigService), adminService, app.get(SimulatedPaymentProvider));
          if (due.status === 'REQUIRED') expect(await worker.recoverApprovedRefunds(1)).toBe(1);
          expect(await worker.recoverApprovedRefunds(1)).toBe(0);
        } finally { scoped.mockRestore(); }
        due = await read();
        expect(due).toMatchObject({ status: 'PROCESSING', currentOperationId: expect.any(String) });
        expect(await prisma.paymentProviderEvent.count({ where: {
          paymentAttemptId: attendee.payment.attemptId, outcome: 'REFUND_INITIATED',
        } })).toBe(1);
        await outcome(due, 'UNKNOWN');
        expect(await read()).toMatchObject({ status: 'PROCESSING', completedAt: null });
        await outcome(due, 'SUCCEEDED');
        expect(await state(attendee.registration.id)).toMatchObject({
          status: 'CANCELLED', paymentStatus: 'REFUNDED',
          endReason: reason === 'EVENT_CANCELLED' ? 'EVENT_CANCELLED' : 'MATERIAL_CHANGE_WITHDRAWAL',
          refunds: [{ status: 'COMPLETED', currentOperationId: due.currentOperationId }],
        });
        expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      },
    );

    it('G reclassification retains the confirmed processing operation and a later cancellation supersedes entitlement', async () => {
      const f = await registrationFixture();
      const attendee = await online(f, true);
      const voluntary = await withdrawals.requestWithdrawal(attendee.registration.id, attendee.student.account.id);
      await withdrawals.decideWithdrawal(f.event.id, voluntary.id, f.admin.account.id, 'APPROVE');
      const read = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      const first = await read();
      expect(first).toMatchObject({ status: 'PROCESSING', currentOperationId: expect.any(String) });
      await publish(f);
      await exceptional(attendee.registration.id, attendee.student.account.id);
      expect(await read()).toMatchObject({ id: first.id, reason: 'MATERIAL_CHANGE',
        currentOperationId: first.currentOperationId, providerRefundRef: first.providerRefundRef });
      await cancellations.cancelDirectly(f.event.id, f.admin.deanship.id, 'Final closure');
      const cancelled = await state(attendee.registration.id);
      expect(cancelled).toMatchObject({ status: 'CANCELLED', endReason: 'EVENT_CANCELLED',
        refunds: [{ id: first.id, reason: 'EVENT_CANCELLED', status: 'PROCESSING', currentOperationId: first.currentOperationId }],
      });
      expect(cancelled.withdrawalRequests.map(row => row.status)).toEqual(['SUPERSEDED', 'SUPERSEDED']);
      await outcome(first, 'SUCCEEDED');
      const settled = await state(attendee.registration.id);
      expect(settled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', endReason: 'EVENT_CANCELLED' });
      expect(settled.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
    });

    it.each(['later', 'earlier'] as const)('H %s revised deadlines retain provider chronology and obey native grace constraints', async direction => {
      const f = await registrationFixture();
      const attempt = await online(f);
      const pending = await createPendingCashAttendee(f.event.id);
      const original = await event(f.event.id);
      const old = await state(attempt.registration.id);
      const priorAttempt = old.payments[0].attempts[0];
      const shift = direction === 'earlier' ? -DAY_MS : DAY_MS;
      const startsAt = new Date(original.startsAt!.getTime() + shift);
      const deadline = new Date(original.registrationDeadlineAt!.getTime() + shift);
      const candidate = await draft(f, { startsAt: startsAt.toISOString(), registrationDeadlineAt: deadline.toISOString() });
      await submit(f, candidate.id);
      await approveSupervisor(f, candidate.id);
      const beforePromotion = await event(f.event.id);
      try {
        await approveDeanship(f, candidate.id);
      } catch (error) {
        expect(await event(f.event.id)).toEqual(beforePromotion);
        expect(await state(attempt.registration.id)).toEqual(old);
        expect(await revision(candidate.id)).toMatchObject({ state: 'PENDING_APPROVAL' });
        throw error;
      }
      const appliedRevision = await revision(candidate.id);
      expect(appliedRevision).toMatchObject({ state: 'APPLIED' });
      const after = await state(attempt.registration.id);
      expect(after.paymentDeadlineAt).toEqual(direction === 'earlier' ? deadline : old.paymentDeadlineAt);
      const effectiveDeadline = direction === 'earlier' ? deadline : priorAttempt.nominalDeadlineAt;
      const effectiveGrace = new Date(Math.min(
        priorAttempt.processingGraceEndsAt.getTime(), effectiveDeadline.getTime() + 30 * 60_000, startsAt.getTime(),
      ));
      expect(after).toMatchObject({ amountDue: old.amountDue, generation: old.generation });
      expect(after.payments[0].attempts).toEqual([expect.objectContaining({
        initiatedAt: priorAttempt.initiatedAt, nominalDeadlineAt: priorAttempt.nominalDeadlineAt,
        processingGraceEndsAt: priorAttempt.processingGraceEndsAt,
        eventEffectiveDeadlineAt: effectiveDeadline,
        eventEffectiveGraceEndsAt: effectiveGrace,
      })]);
      expect((await state(pending.registration.id)).payments[0].status).toBe('AWAITING_CASH');
      if (direction === 'later') {
        const occurredAt = appliedRevision.resolvedAt;
        if (!occurredAt) throw new Error('Applied revision is missing its publication timestamp');
        expect(occurredAt.getTime()).toBeGreaterThanOrEqual(priorAttempt.initiatedAt.getTime());
        expect(occurredAt.getTime()).toBeLessThan((await clock()).getTime());
        expect(occurredAt.getTime()).toBeLessThan(effectiveGrace.getTime());
        expect(occurredAt.getTime()).toBeLessThan(startsAt.getTime());
        const signed = await createEventProviderCallback(attempt.provider, attempt.payment.attemptId, 'SUCCEEDED', { occurredAt });
        await attempt.callbacks.processSignedEvent(signed);
        const receipt = await prisma.paymentProviderEvent.findFirstOrThrow({
          where: { paymentAttemptId: attempt.payment.attemptId, outcome: 'SUCCEEDED' },
          select: { providerOccurredAt: true, receivedAt: true },
        });
        expect(receipt.providerOccurredAt).toEqual(occurredAt);
        expect(receipt.receivedAt.getTime()).toBeGreaterThan(occurredAt.getTime());
      } else {
        await attempt.callbacks.processSignedEvent(await attempt.success());
      }
      expect(await state(attempt.registration.id)).toMatchObject({ status: 'CONFIRMED' });
    });

    it('H a full revised event permanently invalidates in-flight attempts, even after capacity increases', async () => {
      const f = await registrationFixture();
      await cashPaid(f);
      const pending = await online(f);
      await publish(f, { capacity: 1 });
      const payment = (await state(pending.registration.id)).payments[0];
      const invalidated = payment.attempts[0];
      expect(invalidated).toMatchObject({ eventInvalidatedAt: expect.any(Date), eventInvalidationReason: 'CAPACITY_FILLED' });
      await publish(f, { capacity: 3, location: 'Larger venue' });
      await pending.callbacks.processSignedEvent(await pending.success());
      expect(await state(pending.registration.id)).toMatchObject({
        payments: [{ status: 'REFUND_REQUIRED', attempts: [{ eventInvalidatedAt: invalidated.eventInvalidatedAt }] }],
        refunds: [{ status: 'REQUIRED', amount: payment.amount }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
    });

    it.each(['primary', 'accepted', 'submitted', 'draft', 'declined', 'cancelled', 'historical', 'none'] as const)(
      'I archive guard treats %s event participation according to its current state',
      async mode => {
        if (mode === 'none') {
          const club = await createClub();
          await clubsService.archive(club.id);
          expect(await prisma.club.findUnique({ where: { id: club.id } })).toMatchObject({ status: 'ARCHIVED' });
          return;
        }
        const f = await registrationFixture();
        let clubId = f.club.id;
        if (mode === 'accepted' || mode === 'declined') {
          const pair = await collaboration(f);
          clubId = pair.club.id;
          if (mode === 'declined') await prisma.eventClub.update({
            where: { id: pair.row.id }, data: { status: 'DECLINED', acceptedRevision: null },
          });
        } else if (mode === 'submitted' || mode === 'draft') {
          const candidateClub = await createClub();
          clubId = candidateClub.id;
          await createSupervisor([clubId]);
          const candidate = await draft(f, { collaboratingClubIds: [clubId] });
          if (mode === 'submitted') await submit(f, candidate.id);
        } else if (mode === 'cancelled') {
          await cancellations.cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancelled');
        } else if (mode === 'historical') {
          const past = new Date((await clock()).getTime() - DAY_MS);
          await prisma.event.update({ where: { id: f.event.id }, data: { startsAt: past, endsAt: past } });
        }
        if (['primary', 'accepted', 'submitted'].includes(mode)) {
          await expect(clubsService.archive(clubId)).rejects.toBeInstanceOf(ConflictException);
          expect(await prisma.club.findUnique({ where: { id: clubId } })).toMatchObject({ status: 'ACTIVE' });
        } else {
          await clubsService.archive(clubId);
          expect(await prisma.club.findUnique({ where: { id: clubId } })).toMatchObject({ status: 'ARCHIVED' });
        }
      },
    );

    it('J cancellation racing final approval cannot restore a cancelled event', async () => {
      const f = await registrationFixture({ isFree: true });
      const student = await createStudent();
      const registration = await registrationService().register(f.event.id, student.account.id);
      const candidate = await draft(f);
      await submit(f, candidate.id);
      await approveSupervisor(f, candidate.id);
      const results = await Promise.allSettled([
        approveDeanship(f, candidate.id), cancellations.cancelDirectly(f.event.id, f.admin.deanship.id, 'Race closure'),
      ]);
      expect(results[1].status).toBe('fulfilled');
      if (results[0].status === 'rejected') expect(results[0].reason).toBeInstanceOf(ConflictException);
      expect(await event(f.event.id)).toMatchObject({ status: 'CANCELLED', registrationOpen: false, registrationFrozenAt: null });
      expect(['APPLIED', 'SUPERSEDED']).toContain((await revision(candidate.id)).state);
      const after = await state(registration.id);
      expect(after).toMatchObject({ status: 'CANCELLED', endReason: 'EVENT_CANCELLED' });
      expect(after.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
    });

    it('J candidate withdrawal racing final approval leaves one consistent terminal revision', async () => {
      const f = await registrationFixture();
      const candidate = await draft(f);
      await submit(f, candidate.id);
      await approveSupervisor(f, candidate.id);
      const outcomes = await Promise.allSettled([
        approveDeanship(f, candidate.id), revisions.withdrawRevision(f.event.id, candidate.id, f.admin.account.id),
      ]);
      expect(outcomes.filter(row => row.status === 'fulfilled')).toHaveLength(1);
      const terminal = await revision(candidate.id);
      expect(terminal.state).toBe(outcomes[0].status === 'fulfilled' ? 'APPLIED' : 'SUPERSEDED');
      expect(await event(f.event.id)).toMatchObject({
        status: 'PUBLISHED', registrationFrozenAt: null, revision: terminal.state === 'APPLIED' ? candidate.proposedRevision : 1,
      });
    });

    it('J archive racing revision submission cannot leave an archived club in a submitted candidate', async () => {
      const f = await registrationFixture();
      const club = await createClub();
      const candidate = await draft(f, { collaboratingClubIds: [club.id] });
      const outcomes = await Promise.allSettled([submit(f, candidate.id), clubsService.archive(club.id)]);
      expect(outcomes.filter(row => row.status === 'fulfilled')).toHaveLength(1);
      expect(await revision(candidate.id)).toMatchObject({
        state: outcomes[0].status === 'fulfilled' ? 'AWAITING_COLLABORATORS' : 'DRAFT',
      });
      expect(await prisma.club.findUnique({ where: { id: club.id } })).toMatchObject({
        status: outcomes[1].status === 'fulfilled' ? 'ARCHIVED' : 'ACTIVE',
      });
    });


    it('A minor service enforces authorization, field boundaries, stale writes and freeze', async () => {
      const f = await registrationFixture();
      const service = app.get(EventManagementService);
      const before = await event(f.event.id);
      const input = { expectedRevision: before.revision, expectedUpdatedAt: before.updatedAt.toISOString() };
      const edit = (changes: Partial<typeof input> & { title?: string; description?: string; imageUrl?: string | null }) =>
        service.updatePublishedMinorFields(f.event.id, f.admin.account.id, { ...input, ...changes });
      const outsider = await createStudent();
      await expect(service.updatePublishedMinorFields(f.event.id, outsider.account.id, { ...input, title: 'Forbidden edit' }))
        .rejects.toBeInstanceOf(ForbiddenException);
      for (const changes of [{ title: '  ' }, { title: 'x'.repeat(256) }, { imageUrl: 'javascript:alert(1)' }]) {
        await expect(edit(changes)).rejects.toBeInstanceOf(BadRequestException);
      }
      for (const changes of [{ memberFee: '0.00' }, { eligibility: 'ALL_STUDENTS' }, { capacity: 2 }]) {
        await expect(service.updatePublishedMinorFields(f.event.id, f.admin.account.id, { ...input, ...changes }))
          .rejects.toBeInstanceOf(BadRequestException);
      }
      await edit({ title: 'Corrected title', description: 'Corrected description', imageUrl: null });
      const changed = await event(f.event.id);
      expect(changed).toMatchObject({ title: 'Corrected title', revision: before.revision,
        approvalRound: before.approvalRound, memberFee: before.memberFee, description: 'Corrected description' });
      await expect(edit({ title: 'Stale edit' })).rejects.toBeInstanceOf(ConflictException);
      await expect(edit({ expectedRevision: before.revision + 1, expectedUpdatedAt: changed.updatedAt.toISOString(), title: 'Wrong revision' }))
        .rejects.toBeInstanceOf(ConflictException);
      const candidate = await draft(f);
      await submit(f, candidate.id);
      const frozen = await event(f.event.id);
      await expect(edit({ expectedUpdatedAt: frozen.updatedAt.toISOString(), title: 'Frozen edit' }))
        .rejects.toMatchObject({ response: { code: 'EVENT_REVISION_PENDING' } });
      expect(await event(f.event.id)).toEqual(frozen);
    });

    it('A material publication preserves a newer meeting link edited during review', async () => {
      const f = await registrationFixture();
      await prisma.event.update({ where: { id: f.event.id }, data: { deliveryMode: 'ONLINE', location: 'Zoom' } });
      const candidate = await draft(f, { location: 'Zoom', capacity: 49 });
      await submit(f, candidate.id);
      const frozen = await event(f.event.id);
      const meetingLink = 'https://example.com/sprint-9f-room';
      await http().patch(`/events/${f.event.id}/meeting-link`)
        .set('Authorization', await auth(f.admin.account.id))
        .send({ expectedRevision: frozen.revision, expectedUpdatedAt: frozen.updatedAt.toISOString(), meetingLink })
        .expect(200);
      await approveSupervisor(f, candidate.id);
      await approveDeanship(f, candidate.id);
      expect(await event(f.event.id)).toMatchObject({ meetingLink, capacity: 49, revision: frozen.revision + 1 });
    });

    it('D repeated staff rejection preserves decision evidence and unfreezes the original publication', async () => {
      const f = await registrationFixture();
      const before = await event(f.event.id);
      const candidate = await draft(f);
      await submit(f, candidate.id);
      const reject = (note: string) => revisions.decideRevision(f.event.id, candidate.id, f.reviewer.account.id, 'REJECT', note);
      await reject('Preserve original rejection reason');
      const evidence = await prisma.eventApproval.findMany({ where: { eventRevisionId: candidate.id }, orderBy: { id: 'asc' } });
      expect(evidence).toEqual(expect.arrayContaining([expect.objectContaining({
        status: 'REJECTED', note: 'Preserve original rejection reason', decidedAt: expect.any(Date),
      })]));
      expect(await reject('Attempt to replace note')).toMatchObject({ alreadyDecided: true });
      expect(await prisma.eventApproval.findMany({ where: { eventRevisionId: candidate.id }, orderBy: { id: 'asc' } })).toEqual(evidence);
      expect(await event(f.event.id)).toMatchObject({ status: 'PUBLISHED', revision: before.revision,
        location: before.location, registrationFrozenAt: null });
    });

    it('J provider capture racing a capacity reduction respects the winning locked state', async () => {
      const f = await registrationFixture();
      await cashPaid(f);
      const attendee = await online(f);
      const candidate = await draft(f, { capacity: 1 });
      await submit(f, candidate.id);
      await approveSupervisor(f, candidate.id);
      const signed = await attendee.success();
      const [approval, capture] = await Promise.allSettled([
        approveDeanship(f, candidate.id), attendee.callbacks.processSignedEvent(signed),
      ]);
      expect(capture.status).toBe('fulfilled');
      const after = await state(attendee.registration.id);
      if (approval.status === 'fulfilled') {
        expect(await event(f.event.id)).toMatchObject({ capacity: 1, revision: candidate.proposedRevision });
        expect(after).toMatchObject({ payments: [{ status: 'REFUND_REQUIRED' }], refunds: [{ status: 'REQUIRED' }] });
        expect(await confirmedAttendeeCount(f.event.id)).toBe(1);
      } else {
        expect(approval.reason).toBeInstanceOf(ConflictException);
        expect(await revision(candidate.id)).toMatchObject({ state: 'PENDING_APPROVAL' });
        expect(await event(f.event.id)).toMatchObject({ capacity: 50, revision: candidate.baseRevision });
        expect(after).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', refunds: [] });
        expect(await confirmedAttendeeCount(f.event.id)).toBe(2);
      }
    });

    it('I an already-started event is outside the upcoming archive guard', async () => {
      const f = await registrationFixture({ isFree: true });
      const now = (await clock()).getTime();
      await prisma.event.update({ where: { id: f.event.id }, data: {
        startsAt: new Date(now - 60_000), endsAt: new Date(now + 60_000),
        registrationDeadlineAt: new Date(now - 120_000),
      } });
      await clubsService.archive(f.club.id);
      expect(await prisma.club.findUnique({ where: { id: f.club.id } })).toMatchObject({ status: 'ARCHIVED' });
      expect(await event(f.event.id)).toMatchObject({ status: 'PUBLISHED' });
    });

    it('J registration racing submission either uses approved terms or is rejected by freeze', async () => {
      const f = await registrationFixture({ isFree: true });
      const student = await createStudent();
      const candidate = await draft(f);
      const [submission, registration] = await Promise.allSettled([
        submit(f, candidate.id), registrationService().register(f.event.id, student.account.id),
      ]);
      expect(submission.status).toBe('fulfilled');
      const current = await event(f.event.id);
      expect(current).toMatchObject({ status: 'PUBLISHED', revision: candidate.baseRevision, registrationFrozenAt: expect.any(Date) });
      const rows = await prisma.eventRegistration.findMany({ where: { eventId: f.event.id, accountId: student.account.id } });
      if (registration.status === 'fulfilled') {
        expect(rows).toEqual([expect.objectContaining({ registeredRevision: candidate.baseRevision, status: 'CONFIRMED' })]);
      } else {
        expect(registration.reason).toBeInstanceOf(ConflictException);
        expect(rows).toEqual([]);
      }
    });


    it('E a pending or rejected candidate creates no exceptional withdrawal entitlement', async () => {
      const f = await registrationFixture({ isFree: true });
      const student = await createStudent();
      const attendee = await registrationService().register(f.event.id, student.account.id);
      const candidate = await draft(f);
      await submit(f, candidate.id);
      await expect(exceptional(attendee.id, student.account.id)).rejects.toBeInstanceOf(ConflictException);
      await revisions.decideRevision(f.event.id, candidate.id, f.reviewer.account.id, 'REJECT', 'Keep current venue');
      await expect(exceptional(attendee.id, student.account.id)).rejects.toBeInstanceOf(ConflictException);
      expect(await state(attendee.id)).toMatchObject({ status: 'CONFIRMED', withdrawalRequests: [], refunds: [] });
    });

    it('G a failed exceptional online refund preserves entitlement across authorized retry', async () => {
      const f = await registrationFixture();
      const attendee = await online(f, true);
      const candidate = await publish(f);
      await exceptional(attendee.registration.id, attendee.student.account.id);
      const read = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      const service = app.get(EventOnlineRefundsService);
      const due = await read();
      await service.initiateOrRetryRefund(f.event.id, due.id, f.admin.account.id);
      const first = await read();
      await outcome(first, 'FAILED');
      expect(await state(attendee.registration.id)).toMatchObject({
        status: 'CONFIRMED', paymentStatus: 'PAID',
        refunds: [{ id: due.id, reason: 'MATERIAL_CHANGE', status: 'FAILED', completedAt: null }],
        withdrawalRequests: [{ revisionId: candidate.id, status: 'APPROVED', completedAt: null }],
      });
      await service.initiateOrRetryRefund(f.event.id, due.id, f.admin.account.id);
      const retry = await read();
      expect(retry).toMatchObject({ id: first.id, status: 'PROCESSING', providerRefundRef: first.providerRefundRef });
      expect(retry.currentOperationId).not.toBe(first.currentOperationId);
      await outcome(first, 'FAILED');
      expect(await read()).toMatchObject({ status: 'PROCESSING', currentOperationId: retry.currentOperationId });
      await outcome(retry, 'SUCCEEDED');
      expect(await state(attendee.registration.id)).toMatchObject({
        status: 'CANCELLED', endReason: 'MATERIAL_CHANGE_WITHDRAWAL', paymentStatus: 'REFUNDED',
        withdrawalRequests: [{ revisionId: candidate.id, status: 'COMPLETED' }],
        refunds: [{ id: first.id, status: 'COMPLETED', currentOperationId: retry.currentOperationId }],
      });
    });


    it('H a short deadline reduction preserves original provider evidence and permits valid capture', async () => {
      const f = await registrationFixture();
      const attempt = await online(f);
      const original = await event(f.event.id);
      const before = (await state(attempt.registration.id)).payments[0].attempts[0];
      const revised = new Date(original.registrationDeadlineAt!.getTime() - 5 * 60_000);
      await publish(f, { registrationDeadlineAt: revised.toISOString() });
      const after = await state(attempt.registration.id);
      expect(after.paymentDeadlineAt).toEqual(revised);
      expect(after.payments[0].attempts).toEqual([expect.objectContaining({
        initiatedAt: before.initiatedAt,
        nominalDeadlineAt: before.nominalDeadlineAt,
        processingGraceEndsAt: before.processingGraceEndsAt,
        eventEffectiveDeadlineAt: revised,
        eventEffectiveGraceEndsAt: new Date(Math.min(before.processingGraceEndsAt.getTime(), revised.getTime() + 30 * 60_000, original.startsAt!.getTime())),
      })]);
      await attempt.callbacks.processSignedEvent(await attempt.success());
      expect(await state(attempt.registration.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    });


    it('J successful exceptional refund racing whole-event cancellation settles once', async () => {
      const f = await registrationFixture();
      const attendee = await online(f, true);
      await publish(f);
      await exceptional(attendee.registration.id, attendee.student.account.id);
      const record = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      const due = await record();
      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(f.event.id, due.id, f.admin.account.id);
      const processing = await record();
      await Promise.all([
        outcome(processing, 'SUCCEEDED'),
        cancellations.cancelDirectly(f.event.id, f.admin.deanship.id, 'Cancellation racing settlement'),
      ]);
      expect(await event(f.event.id)).toMatchObject({ status: 'CANCELLED' });
      const after = await state(attendee.registration.id);
      expect(after).toMatchObject({
        status: 'CANCELLED', paymentStatus: 'REFUNDED', payments: [{ status: 'REFUNDED' }],
        refunds: [{ id: due.id, status: 'COMPLETED', currentOperationId: processing.currentOperationId }],
      });
      expect(['MATERIAL_CHANGE_WITHDRAWAL', 'EVENT_CANCELLED']).toContain(after.endReason);
      expect(after.history.filter(row => row.kind === 'CANCELLED')).toHaveLength(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });


    it('G adding a collaborator converts an attendee without duplicating or misapplying an exceptional refund', async () => {
      const f = await registrationFixture();
      const attendee = await online(f, true);
      await publish(f);
      await exceptional(attendee.registration.id, attendee.student.account.id);
      const read = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(f.event.id, (await read()).id, f.admin.account.id);
      const original = await read();

      const club = await createClub();
      const clubAdmin = await createAdmin(club.id);
      await prisma.club.update({ where: { id: club.id }, data: { supervisorId: f.reviewer.supervisor.id } });
      await addActiveMembership(club.id, attendee.student.student.id);
      const now = (await clock()).getTime();
      await prisma.boardAppointment.create({ data: {
        clubId: club.id, studentId: attendee.student.student.id, position: 'Board Member',
        startDate: new Date(now - DAY_MS), endDate: new Date(now + 90 * DAY_MS),
      } });
      const candidate = await draft(f, { collaboratingClubIds: [club.id], location: 'Joint venue' });
      await submit(f, candidate.id);
      await revisions.decideCollaboration(f.event.id, candidate.id, club.id, clubAdmin.account.id, 'ACCEPT');
      await approveSupervisor(f, candidate.id);
      await approveDeanship(f, candidate.id);
      const converted = await state(attendee.registration.id);
      expect(converted).toMatchObject({
        status: 'CONFIRMED', generation: 2, participationType: 'ORGANIZER', paymentStatus: 'NOT_REQUIRED',
        withdrawalRequests: [{ status: 'SUPERSEDED' }],
        refunds: [{ id: original.id, generation: 1, reason: 'ORGANIZER_CONVERSION', status: 'PROCESSING',
          currentOperationId: original.currentOperationId, providerRefundRef: original.providerRefundRef, amount: original.amount }],
      });
      await expect(exceptional(attendee.registration.id, attendee.student.account.id)).rejects.toBeInstanceOf(ConflictException);
      await outcome(original, 'SUCCEEDED');
      expect(await state(attendee.registration.id)).toMatchObject({
        status: 'CONFIRMED', generation: 2, participationType: 'ORGANIZER', paymentStatus: 'NOT_REQUIRED',
        refunds: [{ id: original.id, generation: 1, status: 'COMPLETED' }],
        payments: [{ status: 'REFUNDED' }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

    it('H a subsequent extension preserves shortened effective terms and new registrations receive the revised terms', async () => {
      const f = await registrationFixture();
      const original = await event(f.event.id);
      const deadline = new Date(original.registrationDeadlineAt!.getTime() - DAY_MS);
      const start = new Date(deadline.getTime() + 10 * 60_000);
      const capture = await online(f);
      const before = await state(capture.registration.id);
      await publish(f, { startsAt: start.toISOString(), registrationDeadlineAt: deadline.toISOString() });
      const early = await state(capture.registration.id);
      expect(early.payments[0].attempts[0]).toMatchObject({
        initiatedAt: before.payments[0].attempts[0].initiatedAt,
        nominalDeadlineAt: before.payments[0].attempts[0].nominalDeadlineAt,
        processingGraceEndsAt: before.payments[0].attempts[0].processingGraceEndsAt,
        eventEffectiveDeadlineAt: deadline, eventEffectiveGraceEndsAt: start,
      });
      await publish(f, { startsAt: original.startsAt!.toISOString(), registrationDeadlineAt: original.registrationDeadlineAt!.toISOString(),
        location: 'Further revised venue' });
      expect(await state(capture.registration.id)).toMatchObject({
        paymentDeadlineAt: deadline, amountDue: before.amountDue, generation: before.generation,
        payments: [{ attempts: [{ eventEffectiveDeadlineAt: deadline, eventEffectiveGraceEndsAt: start }] }],
      });
      const late = await createStudent();
      const newRegistration = await registrationService().register(f.event.id, late.account.id);
      expect(newRegistration).toMatchObject({ paymentDeadlineAt: original.registrationDeadlineAt!.toISOString(), registeredRevision: (await event(f.event.id)).revision });
      const retry = () => capture.online.initiateOnlinePayment(capture.student.account.id, capture.registration.id);
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(new Date(start.getTime() - 1));
      try {
        expect(await retry()).toMatchObject({
          existingAttempt: true, attemptId: capture.payment.attemptId, graceEndsAt: start,
          attempt: { initiatedAt: before.payments[0].attempts[0].initiatedAt,
            nominalDeadlineAt: before.payments[0].attempts[0].nominalDeadlineAt,
            processingGraceEndsAt: before.payments[0].attempts[0].processingGraceEndsAt,
            eventEffectiveDeadlineAt: deadline, eventEffectiveGraceEndsAt: start },
        });
        time.mockResolvedValue(start);
        await expect(retry()).rejects.toBeInstanceOf(ConflictException);
      } finally {
        time.mockRestore();
      }
      expect((await state(capture.registration.id)).payments[0].attempts).toHaveLength(1);
    });

    it.each(['within', 'at', 'after', 'initiated too late'] as const)('H callback %s the revised entitlement settles correctly exactly once', async mode => {
      const f = await registrationFixture();
      const original = await event(f.event.id);
      const deadline = new Date(original.registrationDeadlineAt!.getTime() - DAY_MS);
      const attendee = await online(f);
      const id = attendee.payment.attemptId;
      if (mode === 'initiated too late') {
        // Keep the original chronology valid while placing initiation after the revised cutoff.
        await prisma.paymentAttempt.update({ where: { id }, data: { initiatedAt: new Date(deadline.getTime() + 1) } });
      }
      await publish(f, { registrationDeadlineAt: deadline.toISOString() });
      const attempt = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id } });
      const grace = new Date(deadline.getTime() + 30 * 60_000);
      expect(attempt).toMatchObject({ eventEffectiveDeadlineAt: deadline, eventEffectiveGraceEndsAt: grace });
      const offset = mode === 'at' ? 0 : mode === 'after' ? 1 : -1;
      const occurredAt = new Date(grace.getTime() + offset);
      const signed = await createEventProviderCallback(attendee.provider, id, 'SUCCEEDED', { occurredAt });
      const time = jest.spyOn(eventClock, 'getEventTransactionTime').mockResolvedValue(occurredAt);
      const receipt = jest.spyOn(prisma, '$queryRaw');
      try {
        receipt.mockResolvedValueOnce([{ now: occurredAt }]);
        await attendee.callbacks.processSignedEvent(signed);
        receipt.mockResolvedValueOnce([{ now: occurredAt }]);
        expect(await attendee.callbacks.processSignedEvent(signed)).toMatchObject({ duplicate: true });
      } finally {
        receipt.mockRestore();
        time.mockRestore();
      }
      const after = await state(attendee.registration.id);
      if (mode === 'within') {
        expect(after).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', refunds: [] });
        expect(after.history.filter(row => row.kind === 'CONFIRMED')).toHaveLength(1);
      } else {
        expect(after).toMatchObject({
          payments: [{ status: 'REFUND_REQUIRED' }],
          refunds: [{ amount: after.payments[0].amount, status: 'REQUIRED' }],
        });
        expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
      }
    });

    it('H native PostgreSQL checks reject invalid effective pairs and preserve original chronology', async () => {
      const f = await registrationFixture();
      const capture = await online(f);
      const id = capture.payment.attemptId;
      const attempt = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id } });
      const nominal = attempt.nominalDeadlineAt;
      const grace = attempt.processingGraceEndsAt;
      const shift = (value: Date, ms: number) => new Date(value.getTime() + ms);
      expect(attempt).toMatchObject({ eventEffectiveDeadlineAt: null, eventEffectiveGraceEndsAt: null });
      const pairs = [
        [nominal, null], [null, grace], [shift(nominal, 1), grace],
        [nominal, shift(grace, 1)], [nominal, shift(nominal, -1)],
        [shift(nominal, -DAY_MS), grace],
      ];
      for (const [effective, effectiveGrace] of pairs) {
        await expect(prisma.$executeRaw`
          UPDATE "PaymentAttempt" SET "eventEffectiveDeadlineAt" = ${effective}, "eventEffectiveGraceEndsAt" = ${effectiveGrace}
          WHERE id = ${id}::uuid
        `).rejects.toMatchObject({ meta: { driverAdapterError: { message: expect.stringContaining('s9_event_attempt_effective_deadline_check') } } });
      }
      await expect(prisma.$executeRaw`
        UPDATE "PaymentAttempt" SET "initiatedAt" = "nominalDeadlineAt" WHERE id = ${id}::uuid
      `).rejects.toMatchObject({ meta: { driverAdapterError: { message: expect.stringContaining('s6_attempt_deadline_check') } } });
      expect(await prisma.paymentAttempt.findUniqueOrThrow({ where: { id } })).toEqual(attempt);
      await capture.callbacks.processSignedEvent(await capture.success());
      expect(await state(capture.registration.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    });

    it('H overdue cash after publication expires exactly once and is no longer collectible', async () => {
      const f = await registrationFixture();
      const attendee = await createPendingCashAttendee(f.event.id);
      await moveEventPaymentDeadline(f.event.id, new Date((await clock()).getTime() - 1000));
      await publish(f);
      expect(await state(attendee.registration.id)).toMatchObject({ payments: [{ status: 'EXPIRED' }] });
      await expect(eventPaymentsService().confirmCashPayment(f.admin.account.id, f.event.id, attendee.payment.id))
        .rejects.toBeInstanceOf(ConflictException);
      const expiration = app.get(EventPaymentExpirationService);
      await expiration.expireRegistration(attendee.registration.id);
      const expired = await state(attendee.registration.id);
      expect(expired).toMatchObject({ status: 'EXPIRED', payments: [{ status: 'EXPIRED' }] });
      expect(expired.history.filter(row => row.kind === 'EXPIRED')).toHaveLength(1);
      expect(await expiration.expireRegistration(attendee.registration.id)).toBe(false);
      expect(await state(attendee.registration.id)).toEqual(expired);
    });

    it('A original collaborator acceptance keeps its route authorization and revision validation', async () => {
      const f = await fixture();
      const club = await createClub();
      const admin = await createAdmin(club.id);
      await service.inviteClub(f.event.id, f.admin.account.id, { clubId: club.id, expectedRevision: 1 });
      const path = `/events/${f.event.id}/clubs/${club.id}/accept`;
      await http().patch(path).send({ expectedRevision: 2 }).expect(401);
      await http().patch(path).set('Authorization', await auth(f.admin.account.id)).send({ expectedRevision: 2 }).expect(403);
      const token = await auth(admin.account.id);
      await http().patch(path).set('Authorization', token).send({ expectedRevision: 'invalid' }).expect(400);
      await http().patch(path).set('Authorization', token).send({ expectedRevision: 1 }).expect(409);
      await http().patch(path).set('Authorization', token).send({ expectedRevision: 2 }).expect(200);
      expect(await prisma.eventClub.findFirstOrThrow({ where: { eventId: f.event.id, clubId: club.id } }))
        .toMatchObject({ status: 'ACCEPTED', acceptedRevision: 2, respondedByAccountId: admin.account.id });
    });

    it('F exceptional cash rejects incomplete or unrelated evidence without changing financial state', async () => {
      const f = await registrationFixture();
      const attendee = await cashPaid(f);
      const applied = await publish(f);
      await exceptional(attendee.registration.id, attendee.student.account.id);
      const unpaid = await state(attendee.registration.id);
      const refund = unpaid.refunds[0];
      const withdrawal = unpaid.withdrawalRequests[0];
      const unapplied = await draft(f, { location: 'Unapproved replacement' });
      const other = await registrationFixture({ isFree: true });
      const unrelated = await publish(other);
      const settle = () => refunds.confirmCashRefund(f.event.id, refund.id, f.admin.account.id);
      for (const evidence of [
        { revisionId: null, generation: withdrawal.generation },
        { revisionId: unapplied.id, generation: withdrawal.generation },
        { revisionId: unrelated.id, generation: withdrawal.generation },
        { revisionId: applied.id, generation: withdrawal.generation + 1 },
      ]) {
        await prisma.eventWithdrawalRequest.update({ where: { id: withdrawal.id }, data: evidence });
        const before = await state(attendee.registration.id);
        await expect(settle()).rejects.toMatchObject({ response: { code: 'REFUND_NOT_DUE' } });
        expect(await state(attendee.registration.id)).toEqual(before);
      }
      await prisma.eventWithdrawalRequest.update({ where: { id: withdrawal.id },
        data: { revisionId: applied.id, generation: withdrawal.generation } });
      await prisma.eventRegistration.update({ where: { id: attendee.registration.id }, data: { generation: unpaid.generation + 1 } });
      const mismatched = await state(attendee.registration.id);
      await expect(settle()).rejects.toBeInstanceOf(ConflictException);
      expect(await state(attendee.registration.id)).toEqual(mismatched);
      await prisma.eventRegistration.update({ where: { id: attendee.registration.id }, data: { generation: unpaid.generation } });
      await settle();
      expect(await state(attendee.registration.id)).toMatchObject({
        status: 'CANCELLED', endReason: 'MATERIAL_CHANGE_WITHDRAWAL',
        payments: [{ status: 'REFUNDED' }], refunds: [{ id: refund.id, status: 'COMPLETED' }],
      });
    });

   it('F an administrator cannot repay their own exceptional cash obligation', async () => {
  const f = await registrationFixture();

  const attendee = await cashPaid(f);

  await publish(f);

  await exceptional(
    attendee.registration.id,
    attendee.student.account.id,
  );

  const original = await state(
    attendee.registration.id,
  );

  expect(original.refunds).toEqual([
    expect.objectContaining({
      reason: 'MATERIAL_CHANGE',
      status: 'REQUIRED',
      generation: 1,
    }),
  ]);

  const assignmentTime = (await clock()).getTime();

  await addActiveMembership(
    f.club.id,
    attendee.student.student.id,
  );

  const appointment = await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,
      studentId: attendee.student.student.id,
      position: 'Board Member',
      startDate: new Date(assignmentTime - DAY_MS),
      endDate: new Date(assignmentTime + 60 * DAY_MS),
    },
  });

  await adminService.assignAdmin(
    f.club.id,
    {
      boardAppointmentId: appointment.id,
      position: 'SECOND_ADMIN',
    },
    f.admin.deanship.id,
  );

  await convertAttendeeThroughCollaboration(
    f,
    attendee.student.student.id,
  );

  const before = await state(
    attendee.registration.id,
  );

  expect(before).toMatchObject({
    participationType: 'ORGANIZER',
    generation: 2,
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
  });

  expect(before.refunds).toEqual([
    expect.objectContaining({
      id: original.refunds[0].id,
      paymentId: original.refunds[0].paymentId,
      idempotencyKey: original.refunds[0].idempotencyKey,
      amount: original.refunds[0].amount,
      currency: original.refunds[0].currency,
      generation: 1,
      reason: 'ORGANIZER_CONVERSION',
      status: 'REQUIRED',
    }),
  ]);

  await expect(
    refunds.confirmCashRefund(
      f.event.id,
      before.refunds[0].id,
      attendee.student.account.id,
    ),
  ).rejects.toMatchObject({
    response: {
      code: 'SELF_CONFIRMATION_FORBIDDEN',
    },
  });

  expect(
    await state(attendee.registration.id),
  ).toEqual(before);

  await refunds.confirmCashRefund(
    f.event.id,
    before.refunds[0].id,
    f.admin.account.id,
  );

  expect(
    await state(attendee.registration.id),
  ).toMatchObject({
    participationType: 'ORGANIZER',
    generation: 2,
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
    refunds: [
      {
        id: original.refunds[0].id,
        status: 'COMPLETED',
        generation: 1,
      },
    ],
  });
});

    async function membershipApplication(clubId: string, status: 'PENDING_PAYMENT' | 'PAYMENT_PROCESSING') {
      const student = await createStudent();
      const fee = await prisma.clubMembershipFeeVersion.findFirstOrThrow({ where: { clubId } });
      const deadline = new Date((await clock()).getTime() + DAY_MS);
      const grace = new Date(deadline.getTime() + 30 * 60_000);
      const application = await prisma.membershipApplication.create({ data: {
        clubId, studentId: student.student.id, feeVersionId: fee.id, feeType: 'FIRST_TIME',
        quotedAmount: '30.00', status, registrationModeAtSubmission: 'ALWAYS_OPEN',
        paymentDeadlineAt: deadline, originalDeadlineAt: deadline, processingGraceEndsAt: grace,
      } });
      return { student, application, deadline, grace };
    }

    it('H membership attempts retain null effective fields and reject event-only deadline evidence', async () => {
      const f = await registrationFixture();
      const { application, deadline, grace } = await membershipApplication(f.club.id, 'PAYMENT_PROCESSING');
      const payment = await prisma.payment.create({ data: {
        membershipApplicationId: application.id, method: 'ONLINE', provider: 'SIMULATED',
        status: 'PROCESSING', amount: '30.00', currency: 'ILS',
      } });
      const attempt = await prisma.paymentAttempt.create({ data: {
        paymentId: payment.id, provider: 'SIMULATED', status: 'PROCESSING', initiatedAt: await clock(),
        nominalDeadlineAt: deadline, processingGraceEndsAt: grace, idempotencyKey: randomUUID(),
      } });
      const earlier = new Date((await event(f.event.id)).registrationDeadlineAt!.getTime() - DAY_MS);
      await publish(f, { registrationDeadlineAt: earlier.toISOString() });
      await expect(prisma.$executeRaw`
        UPDATE "PaymentAttempt" SET "eventEffectiveDeadlineAt" = ${deadline}, "eventEffectiveGraceEndsAt" = ${grace}
        WHERE id = ${attempt.id}::uuid
      `).rejects.toMatchObject({ meta: { driverAdapterError: { message: expect.stringContaining('s9_event_attempt_effective_deadline_check') } } });
      expect(attempt).toMatchObject({ eventEffectiveDeadlineAt: null, eventEffectiveGraceEndsAt: null });
      expect(await prisma.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).toEqual(attempt);
    });

    it('I rejecting an archive preserves live membership applications and board nominations', async () => {
      const f = await registrationFixture();
      const { application } = await membershipApplication(f.club.id, 'PENDING_PAYMENT');
      const nominee = await createStudent();
      const nominatedAt = await clock();
      const deadline = new Date(nominatedAt.getTime() + 3 * DAY_MS);
      const nomination = await prisma.boardNomination.create({ data: {
        clubId: f.club.id, studentId: nominee.student.id, position: 'Board Member',
        proposedStartDate: deadline, proposedEndDate: new Date(deadline.getTime() + 60 * DAY_MS),
        nominatedById: f.admin.deanship.id, nominatedAt, deadlineAt: deadline, reason: 'NO_MEMBERSHIP',
      } });
      await expect(clubsService.archive(f.club.id)).rejects.toMatchObject({ response: { code: 'CLUB_HAS_UPCOMING_EVENTS' } });
      expect(await prisma.club.findUnique({ where: { id: f.club.id } })).toMatchObject({ status: 'ACTIVE' });
      expect(await prisma.membershipApplication.findUnique({ where: { id: application.id } })).toEqual(application);
      expect(await prisma.boardNomination.findUnique({ where: { id: nomination.id } })).toEqual(nomination);
    });

    it('I initial publication racing archive leaves only a coherent durable winner', async () => {
      const f = await submittedFixture();
      await f.approvals.decide(f.event.id, f.reviewer.account.id, f.decisionDto, 'APPROVED');
      const [publication, archive] = await Promise.allSettled([
        f.approvals.decide(f.event.id, f.admin.deanship.id, f.decisionDto, 'APPROVED'),
        clubsService.archive(f.club.id),
      ]);
      const current = await event(f.event.id);
      const club = await prisma.club.findUniqueOrThrow({ where: { id: f.club.id } });
      if (archive.status === 'fulfilled') {
        expect(club.status).toBe('ARCHIVED');
        expect(publication).toMatchObject({ status: 'rejected', reason: { response: { code: 'APPROVAL_ROUND_BLOCKED' } } });
        expect(current.status).toBe('AWAITING_COLLABORATORS');
        expect(await prisma.eventRegistration.count({ where: { eventId: f.event.id } })).toBe(0);
      } else {
        expect(archive.reason).toBeInstanceOf(ConflictException);
        expect(publication.status).toBe('fulfilled');
        expect(club.status).toBe('ACTIVE');
        expect(current.status).toBe('PUBLISHED');
      }
    });

    it('I final material publication retains archive protection for an incoming collaborator', async () => {
      const f = await registrationFixture();
      const club = await createClub();
      const admin = await createAdmin(club.id);
      await prisma.club.update({ where: { id: club.id }, data: { supervisorId: f.reviewer.supervisor.id } });
      const candidate = await draft(f, { collaboratingClubIds: [club.id] });
      await submit(f, candidate.id);
      await revisions.decideCollaboration(f.event.id, candidate.id, club.id, admin.account.id, 'ACCEPT');
      await approveSupervisor(f, candidate.id);
      const [publication, archive] = await Promise.allSettled([
        approveDeanship(f, candidate.id), clubsService.archive(club.id),
      ]);
      expect(publication.status).toBe('fulfilled');
      expect(archive).toMatchObject({ status: 'rejected', reason: expect.any(ConflictException) });
      expect(await prisma.club.findUnique({ where: { id: club.id } })).toMatchObject({ status: 'ACTIVE' });
      expect(await revision(candidate.id)).toMatchObject({ state: 'APPLIED' });
      expect(await prisma.eventClub.findFirstOrThrow({ where: { eventId: f.event.id, clubId: club.id } }))
        .toMatchObject({ status: 'ACCEPTED', acceptedRevision: candidate.proposedRevision });
    });

    it('H individual and scheduler expiration honor the same shortened grace', async () => {
      const f = await registrationFixture();
      const first = await online(f);
      const second = await online(f);
      const current = await clock();
      const revised = new Date(current.getTime() + 60_000);
      await publish(f, { registrationDeadlineAt: revised.toISOString() });
      const grace = new Date(revised.getTime() + 30 * 60_000);
      const expiration = eventPaymentExpirationService();
      const time = jest.spyOn(eventClock, 'getEventTransactionTime');
      const read = prisma.$queryRaw.bind(prisma);
      const query = jest.spyOn(prisma, '$queryRaw');
      // Restrict the scheduler's real candidate query to the test registrations.
      // The selection predicates, ordering and limit still run in PostgreSQL.
      query.mockImplementation((sql, ...values) => {
        if (Array.isArray(sql)) {
          const fragments = [...sql] as string[];
          const idx = fragments.findIndex(fragment => fragment.includes('ORDER BY') && fragment.includes('r."paymentDeadlineAt" ASC'));
          if (idx >= 0) {
            const at = fragments[idx].indexOf('ORDER BY');
            fragments.splice(idx, 1, fragments[idx].slice(0, at) + ' AND r.id = ', '::uuid ' + fragments[idx].slice(at));
            values.splice(idx, 0, second.registration.id);
            const scoped = Object.assign(fragments, { raw: fragments });
            return read(scoped, ...values);
          }
        }
        return read(sql, ...values);
      });
      try {
        const beforeGrace = new Date(grace.getTime() - 1);
        time.mockResolvedValue(beforeGrace);
        expect(await expiration.expireRegistration(first.registration.id)).toBe(false);
        query.mockResolvedValueOnce([{ now: beforeGrace }]);
        expect(await expiration.expireDueRegistrations()).toBe(0);
        time.mockResolvedValue(grace);
        expect(await expiration.expireRegistration(first.registration.id)).toBe(true);
        query.mockResolvedValueOnce([{ now: grace }]);
        expect(await expiration.expireDueRegistrations()).toBe(1);
      } finally {
        query.mockRestore();
        time.mockRestore();
      }
      for (const attendee of [first, second]) {
        const after = await state(attendee.registration.id);
        expect(after).toMatchObject({ status: 'EXPIRED', payments: [{ status: 'EXPIRED' }] });
        expect(after.history.filter(row => row.kind === 'EXPIRED')).toHaveLength(1);
      }
    });

    it('H verified capture respects a persisted effective nominal cutoff independently of the registration cutoff', async () => {
      const f = await registrationFixture();
      const attendee = await online(f);
      const id = attendee.payment.attemptId;
      const attempt = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id } });
      const deadline = new Date(attempt.initiatedAt.getTime() - 1);
      const grace = new Date(deadline.getTime() + 30 * 60_000);
      // A constraint-valid persisted attempt with stricter terms than the registration.
      await prisma.paymentAttempt.update({ where: { id }, data: {
        eventEffectiveDeadlineAt: deadline, eventEffectiveGraceEndsAt: grace,
      } });
      await expect(attendee.online.initiateOnlinePayment(attendee.student.account.id, attendee.registration.id))
        .rejects.toBeInstanceOf(ConflictException);
      await attendee.callbacks.processSignedEvent(await attendee.success());
      expect(await state(attendee.registration.id)).toMatchObject({
        payments: [{ status: 'REFUND_REQUIRED' }], refunds: [{ status: 'REQUIRED', amount: expect.anything() }],
      });
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

it('J exceptional refund settlement racing approved collaboration preserves the new organizer and settles once', async () => {      const f = await registrationFixture();
      const attendee = await online(f, true);
      await publish(f);
      await exceptional(attendee.registration.id, attendee.student.account.id);
      const findRefund = () => prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: attendee.payment.paymentId } });
      await app.get(EventOnlineRefundsService).initiateOrRetryRefund(f.event.id, (await findRefund()).id, f.admin.account.id);
      const processing = await findRefund();
     await Promise.all([
  convertAttendeeThroughCollaboration(
    f,
    attendee.student.student.id,
  ),
  outcome(processing, 'SUCCEEDED'),
]);
      expect(await state(attendee.registration.id)).toMatchObject({
        status: 'CONFIRMED', participationType: 'ORGANIZER', paymentStatus: 'NOT_REQUIRED', generation: 2,
        refunds: [{ id: processing.id, status: 'COMPLETED', generation: 1, currentOperationId: processing.currentOperationId }],
        payments: [{ status: 'REFUNDED' }],
      });
      expect(await prisma.paymentProviderEvent.count({ where: {
        outcome: 'REFUND_SUCCEEDED', paymentAttemptId: attendee.payment.attemptId, status: 'APPLIED',
      } })).toBe(1);
      expect(await confirmedAttendeeCount(f.event.id)).toBe(0);
    });

  });

});

it('rejects decisions from an unrelated supervisor', async () => {
  const f = await submittedFixture();

  const otherClub =
    await createClub();

  const unrelated =
    await createSupervisor([
      otherClub.id,
    ]);

  await expect(
    f.approvals.decide(
      f.event.id,

      unrelated.account.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toThrow(
    ForbiddenException,
  );



});

it('prevents club administrators from acting as staff reviewers', async () => {
  const f = await submittedFixture();

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.account.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toThrow(
    ForbiddenException,
  );
});

it('requires a nonempty rejection note', async () => {
  const f = await submittedFixture();

  await expect(
    f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        ...f.decisionDto,

        note: '   ',
      },

      'REJECTED',
    ),
  ).rejects.toThrow(
    BadRequestException,
  );

  expect(
    await prisma.eventApproval.count({
      where: {
        eventId: f.event.id,

        status: 'PENDING',
      },
    }),
  ).toBe(2);
});

it('rejects the proposal and supersedes remaining pending decisions', async () => {
  const f = await submittedFixture();

  const result =
    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        ...f.decisionDto,

        note:
          '  Please clarify the workshop objectives.  ',
      },

      'REJECTED',
    );

  expect(result.status)
    .toBe('REJECTED');

  expect(result.publishedAt)
    .toBeNull();

  expect(result.decision.note)
    .toBe(
      'Please clarify the workshop objectives.',
    );

  const records =
    await prisma.eventApproval.findMany({
      where: {
        eventId: f.event.id,
      },
    });

  expect(records)
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reviewerType: 'SUPERVISOR',

          status: 'REJECTED',
        }),

        expect.objectContaining({
          reviewerType: 'DEANSHIP',

          status: 'SUPERSEDED',
        }),
      ]),
    );

  await expect(
    publicService.findOne(
      f.event.id,
    ),
  ).rejects.toThrow(
    NotFoundException,
  );
});

it('preserves an earlier approval when another reviewer rejects', async () => {
  const f = await submittedFixture();

  const first =
    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

  await f.approvals.decide(
    f.event.id,

    f.reviewer.account.id,

    {
      ...f.decisionDto,

      note: 'Venue requires correction.',
    },

    'REJECTED',
  );

  const preserved =
    await prisma.eventApproval.findUniqueOrThrow({
      where: {
        id: first.decision.id,
      },
    });

  expect(preserved.status)
    .toBe('APPROVED');

  expect(preserved.decidedAt)
    .toEqual(
      first.decision.decidedAt,
    );

  expect(preserved.reviewerAccountId)
    .toBe(f.admin.deanship.id);
});

it('preserves the original decision on an identical retry', async () => {
  const f = await submittedFixture();

  const first =
    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        ...f.decisionDto,

        note: 'Approved.',
      },

      'APPROVED',
    );

  const repeated =
    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        ...f.decisionDto,

        note: 'Different retry note.',
      },

      'APPROVED',
    );

  expect(repeated.decision)
    .toEqual(first.decision);
});

it('prevents two Deanship accounts from recording separate institutional votes', async () => {
  const f = await submittedFixture();

  const secondDeanship =
    await prisma.account.create({
      data: {
        email:
          `s8-deanship-${suffix()}@example.com`,

        passwordHash:
          'integration-test-only',

        role: 'DEANSHIP',

        status: 'ACTIVE',
      },
    });

  await f.approvals.decide(
    f.event.id,

    f.admin.deanship.id,

    f.decisionDto,

    'APPROVED',
  );

  await expect(
    f.approvals.decide(
      f.event.id,

      secondDeanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toThrow(
    ConflictException,
  );

  expect(
    await prisma.eventApproval.count({
      where: {
        eventId: f.event.id,

        reviewerType: 'DEANSHIP',
      },
    }),
  ).toBe(1);
});

it('rejects decisions against an outdated revision or round', async () => {
  const f = await submittedFixture();

  await expect(
    f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        expectedRevision: 2,

        expectedRound: 1,
      },

      'APPROVED',
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: expect.objectContaining({
      code: 'STALE_EVENT_REVISION',
    }),
  });

  await expect(
    f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        expectedRevision: 1,

        expectedRound: 2,
      },

      'APPROVED',
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: expect.objectContaining({
      code: 'STALE_APPROVAL_ROUND',
    }),
  });
});

it('refreshes the approval round after supervisor reassignment without transferring old approvals', async () => {
  const f = await submittedFixture();

  const original =
    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

  const replacement =
    await createSupervisor([
      f.club.id,
    ]);

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: expect.objectContaining({
      code: 'APPROVAL_ROUND_REFRESHED',

      approvalRound: 2,
    }),
  });

  const stored =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  expect(stored.status)
    .toBe('PENDING_APPROVAL');

  expect(stored.revision)
    .toBe(1);

  expect(stored.approvalRound)
    .toBe(2);

  expect(stored.publishedAt)
    .toBeNull();

  const historical =
    await prisma.eventApproval.findUniqueOrThrow({
      where: {
        id: original.decision.id,
      },
    });

  expect(historical.status)
    .toBe('APPROVED');

  expect(historical.supersededAt)
    .not.toBeNull();

  expect(historical.decidedAt)
    .toEqual(
      original.decision.decidedAt,
    );

  const current =
    await prisma.eventApproval.findMany({
      where: {
        eventId: f.event.id,

        round: 2,
      },
    });

  expect(current)
    .toHaveLength(2);

  expect(current)
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reviewerType: 'SUPERVISOR',

          reviewerAccountId:
            replacement.account.id,

          status: 'PENDING',
        }),

        expect.objectContaining({
          reviewerType: 'DEANSHIP',

          reviewerAccountId: null,

          status: 'PENDING',
        }),
      ]),
    );
});
it('rejects an old approval round after reviewer reconciliation', async () => {
  const f = await submittedFixture();

  await createSupervisor([
    f.club.id,
  ]);

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: expect.objectContaining({
      code: 'APPROVAL_ROUND_REFRESHED',
    }),
  });

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: expect.objectContaining({
      code: 'STALE_APPROVAL_ROUND',
    }),
  });
});

it('allows publication only after all replacement reviewers approve', async () => {
  const f = await submittedFixture();

  const replacement =
    await createSupervisor([
      f.club.id,
    ]);

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toThrow(
    ConflictException,
  );

  const newVersion = {
    expectedRevision: 1,

    expectedRound: 2,
  };

  await expect(
    f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      newVersion,

      'APPROVED',
    ),
  ).rejects.toThrow(
    ForbiddenException,
  );

  const partial =
    await f.approvals.decide(
      f.event.id,

      replacement.account.id,

      newVersion,

      'APPROVED',
    );

  expect(partial.status)
    .toBe('PENDING_APPROVAL');

  const final =
    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      newVersion,

      'APPROVED',
    );

  expect(final.status)
    .toBe('PUBLISHED');

  expect(final.approvalRound)
    .toBe(2);
});

it('supersedes the round when an assigned supervisor becomes unavailable', async () => {
  const f = await submittedFixture();

  await prisma.club.update({
    where: {
      id: f.club.id,
    },

    data: {
      supervisorId: null,
    },
  });

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: expect.objectContaining({
      code: 'APPROVAL_ROUND_BLOCKED',
    }),
  });

  const stored =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  expect(stored.status)
    .toBe('AWAITING_COLLABORATORS');

  expect(stored.submittedAt)
    .not.toBeNull();

  expect(stored.publishedAt)
    .toBeNull();

  expect(
    await prisma.eventApproval.count({
      where: {
        eventId: f.event.id,

        round: 1,

        status: 'SUPERSEDED',
      },
    }),
  ).toBe(2);
});

it('allows retrying a blocked submission after assigning a valid supervisor', async () => {
  const f = await submittedFixture();

  await prisma.club.update({
    where: {
      id: f.club.id,
    },

    data: {
      supervisorId: null,
    },
  });

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toThrow(
    ConflictException,
  );

  const replacement =
    await createSupervisor([
      f.club.id,
    ]);

  const retried =
    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      1,
    );

  expect(retried.status)
    .toBe('PENDING_APPROVAL');

  expect(retried.approvalRound)
    .toBe(2);

  expect(retried.revision)
    .toBe(1);

  const current =
    await prisma.eventApproval.findMany({
      where: {
        eventId: f.event.id,

        round: 2,
      },
    });

  expect(current)
    .toHaveLength(2);

  expect(current)
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reviewerAccountId:
            replacement.account.id,

          status: 'PENDING',
        }),
      ]),
    );
});

it('creates a fresh round when resubmitting a rejected proposal without content changes', async () => {
  const f = await submittedFixture();

  const rejected =
    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        ...f.decisionDto,

        note: 'Please reconsider the event objectives.',
      },

      'REJECTED',
    );

  const resubmitted =
    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      1,
    );

  expect(resubmitted.status)
    .toBe('PENDING_APPROVAL');

  expect(resubmitted.revision)
    .toBe(1);

  expect(resubmitted.approvalRound)
    .toBe(2);

  const historical =
    await prisma.eventApproval.findUniqueOrThrow({
      where: {
        id: rejected.decision.id,
      },
    });

  expect(historical.status)
    .toBe('REJECTED');

  expect(historical.note)
    .toBe(
      'Please reconsider the event objectives.',
    );

  expect(
    await prisma.eventApproval.count({
      where: {
        eventId: f.event.id,

        round: 2,

        status: 'PENDING',
      },
    }),
  ).toBe(2);
});
it('blocks publication when a participating club is archived', async () => {
  const f = await submittedFixture();

  await f.approvals.decide(
    f.event.id,

    f.reviewer.account.id,

    f.decisionDto,

    'APPROVED',
  );

  await prisma.club.update({
    where: {
      id: f.club.id,
    },

    data: {
      status: 'ARCHIVED',
    },
  });

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toThrow(
    ConflictException,
  );

  const stored =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  expect(stored.publishedAt)
    .toBeNull();
});

it('blocks final approval when the registration deadline has passed', async () => {
  const f = await submittedFixture();

  await f.approvals.decide(
    f.event.id,

    f.reviewer.account.id,

    f.decisionDto,

    'APPROVED',
  );

  // Simulate an expired deadline within
  // the isolated database.

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      registrationDeadlineAt:
        new Date(Date.now() - 60000),
    },
  });

  await expect(
    f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    ),
  ).rejects.toThrow(
    BadRequestException,
  );

  const stored =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  expect(stored.status)
    .toBe('PENDING_APPROVAL');

  expect(stored.publishedAt)
    .toBeNull();

  expect(
    await prisma.eventApproval.count({
      where: {
        eventId: f.event.id,

        status: 'APPROVED',
      },
    }),
  ).toBe(1);
});

it('handles concurrent required approvals and publishes exactly once', async () => {
  const f = await submittedFixture();

  const results =
    await Promise.all([
      f.approvals.decide(
        f.event.id,

        f.reviewer.account.id,

        f.decisionDto,

        'APPROVED',
      ),

      f.approvals.decide(
        f.event.id,

        f.admin.deanship.id,

        f.decisionDto,

        'APPROVED',
      ),
    ]);

  expect(
    results.filter(
      result =>
        result.status === 'PUBLISHED',
    ),
  ).toHaveLength(1);

  const stored =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  expect(stored.status)
    .toBe('PUBLISHED');

  expect(stored.publishedAt)
    .not.toBeNull();

  const repeated =
    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

  expect(repeated.publishedAt)
    .toEqual(stored.publishedAt);

  expect(
    await prisma.eventApproval.count({
      where: {
        eventId: f.event.id,

        status: 'APPROVED',
      },
    }),
  ).toBe(2);
});

describe('Pending proposal editing and renewed consent', () => {
  async function submittedCollaborationFixture() {
    const f = await fixture();

    const target =
      await createClub();

    const targetAdmin =
      await createAdmin(target.id);

    const reviewer =
      await createSupervisor([
        f.club.id,

        target.id,
      ]);

    await service.inviteClub(
      f.event.id,

      f.admin.account.id,

      {
        clubId: target.id,

        expectedRevision: 1,
      },
    );

    await service.respondToInvitation(
      f.event.id,

      target.id,

      targetAdmin.account.id,

      2,

      'ACCEPTED',
    );

    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      2,
    );

    return {
      ...f,

      target,

      targetAdmin,

      reviewer,

      approvals:
       new EventApprovalService(
  prisma,
  createOrganizerParticipationService(),
),

      decisionDto: {
        expectedRevision: 2,

        expectedRound: 1,
      },
    };
  }

  it('preserves approvals on an unchanged submitted proposal', async () => {
    const f = await submittedFixture();

    const approved =
      await f.approvals.decide(
        f.event.id,

        f.reviewer.account.id,

        f.decisionDto,

        'APPROVED',
      );

    const updated =
      await service.saveEvent(
        f.event.id,

        f.admin.account.id,

        saveDto(f.dto, 1),
      );

    expect(updated.status)
      .toBe('PENDING_APPROVAL');

    expect(updated.revision)
      .toBe(1);

    expect(updated.approvalRound)
      .toBe(1);

    const stored =
      await prisma.eventApproval.findUniqueOrThrow({
        where: {
          id: approved.decision.id,
        },
      });

    expect(stored.status)
      .toBe('APPROVED');

    expect(stored.supersededAt)
      .toBeNull();

    expect(stored.decidedAt)
      .toEqual(
        approved.decision.decidedAt,
      );
  });

  it('automatically creates a fresh round after editing a submitted event without collaborators', async () => {
    const f = await submittedFixture();

    const approved =
      await f.approvals.decide(
        f.event.id,

        f.reviewer.account.id,

        f.decisionDto,

        'APPROVED',
      );

    const updated =
      await service.saveEvent(
        f.event.id,

        f.admin.account.id,

        {
          ...saveDto(f.dto, 1),

          title: 'Revised workshop proposal',
        },
      );

    expect(updated.status)
      .toBe('PENDING_APPROVAL');

    expect(updated.revision)
      .toBe(2);

    expect(updated.approvalRound)
      .toBe(2);

    const historical =
      await prisma.eventApproval.findUniqueOrThrow({
        where: {
          id: approved.decision.id,
        },
      });

    expect(historical.status)
      .toBe('APPROVED');

    expect(historical.supersededAt)
      .not.toBeNull();

    expect(
      historical.proposalSnapshot,
    ).toMatchObject({
      title: f.dto.title,

      revision: 1,
    });

    const current =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,

          round: 2,
        },
      });

    expect(current)
      .toHaveLength(2);

    for (const approval of current) {
      expect(approval.status)
        .toBe('PENDING');

      expect(approval.revision)
        .toBe(2);

      expect(
        approval.proposalSnapshot,
      ).toMatchObject({
        title: 'Revised workshop proposal',

        revision: 2,
      });
    }
  });

  it('requires renewed collaborator consent after editing a submitted joint event', async () => {
    const f =
      await submittedCollaborationFixture();

    const updated =
      await service.saveEvent(
        f.event.id,

        f.admin.account.id,

        {
          ...saveDto(f.dto, 2),

          title: 'Revised joint workshop',
        },
      );

    expect(updated.status)
      .toBe('AWAITING_COLLABORATORS');

    expect(updated.revision)
      .toBe(3);

    expect(updated.approvalRound)
      .toBe(1);

    expect(updated.submittedAt)
      .not.toBeNull();

    expect(updated.collaborators[0])
      .toMatchObject({
        status: 'PENDING',

        acceptedRevision: null,

        consentCurrent: false,
      });

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,

          status: 'PENDING',
        },
      }),
    ).toBe(0);
  });

  it('automatically resumes staff approval after renewed consent arrives', async () => {
    const f =
      await submittedCollaborationFixture();

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 2),

        title: 'Updated joint event',
      },
    );

    const resumed =
      await service.respondToInvitation(
        f.event.id,

        f.target.id,

        f.targetAdmin.account.id,

        3,

        'ACCEPTED',
      );

    expect(resumed.status)
      .toBe('PENDING_APPROVAL');

    expect(resumed.revision)
      .toBe(3);

    expect(resumed.approvalRound)
      .toBe(2);

    expect(resumed.collaborators[0])
      .toMatchObject({
        status: 'ACCEPTED',

        acceptedRevision: 3,
      });

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,

          revision: 3,

          round: 2,

          status: 'PENDING',
        },
      }),
    ).toBe(2);
  });

  it('allows corrections while waiting for renewed consent', async () => {
    const f =
      await submittedCollaborationFixture();

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 2),

        title: 'First proposal correction',
      },
    );

    const updated =
      await service.saveEvent(
        f.event.id,

        f.admin.account.id,

        {
          ...saveDto(f.dto, 3),

          title: 'Second proposal correction',
        },
      );

    expect(updated.revision)
      .toBe(4);

    expect(updated.status)
      .toBe('AWAITING_COLLABORATORS');

    expect(updated.submittedAt)
      .not.toBeNull();

    await expect(
      service.respondToInvitation(
        f.event.id,

        f.target.id,

        f.targetAdmin.account.id,

        3,

        'ACCEPTED',
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'STALE_EVENT_REVISION',
      }),
    });
  });

  it('retains renewed consent when event validation prevents automatic resubmission', async () => {
    const f =
      await submittedCollaborationFixture();

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 2),

        registrationDeadlineAt:
          new Date(
            Date.now() - 60000,
          ).toISOString(),
      },
    );

    const accepted =
      await service.respondToInvitation(
        f.event.id,

        f.target.id,

        f.targetAdmin.account.id,

        3,

        'ACCEPTED',
      );

    expect(accepted.status)
      .toBe('AWAITING_COLLABORATORS');

    expect(accepted.approvalRound)
      .toBe(1);

    expect(accepted.collaborators[0])
      .toMatchObject({
        status: 'ACCEPTED',

        acceptedRevision: 3,
      });

    expect(accepted.submissionErrors.length)
      .toBeGreaterThan(0);
  });

  it('remains awaiting collaborators after a renewed invitation is declined', async () => {
    const f =
      await submittedCollaborationFixture();

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 2),

        title: 'Changed collaborative workshop',
      },
    );

    const declined =
      await service.respondToInvitation(
        f.event.id,

        f.target.id,

        f.targetAdmin.account.id,

        3,

        'DECLINED',

        'The revised proposal is unsuitable.',
      );

    expect(declined.status)
      .toBe('AWAITING_COLLABORATORS');

    expect(declined.approvalRound)
      .toBe(1);

    expect(declined.collaborators[0].status)
      .toBe('DECLINED');

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,

          status: 'PENDING',
        },
      }),
    ).toBe(0);
  });

  it('automatically resumes approval after removing the last outstanding collaborator', async () => {
    const f =
      await submittedCollaborationFixture();

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 2),

        title: 'Revised organizer-only proposal',
      },
    );

    const removed =
      await service.removeCollaboratingClub(
        f.event.id,

        f.target.id,

        f.admin.account.id,

        3,
      );

    expect(removed.status)
      .toBe('PENDING_APPROVAL');

    expect(removed.revision)
      .toBe(4);

    expect(removed.approvalRound)
      .toBe(2);

    expect(removed.collaborators)
      .toEqual([]);

    const current =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,

          round: 2,
        },
      });

    expect(current)
      .toHaveLength(2);

    for (const approval of current) {
      expect(approval.coveredClubIds)
        .toEqual([f.club.id]);
    }
  });

  it('moves an edited rejected proposal back to draft without automatic submission', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        ...f.decisionDto,

        note: 'Please revise the event title.',
      },

      'REJECTED',
    );

    const updated =
      await service.saveEvent(
        f.event.id,

        f.admin.account.id,

        {
          ...saveDto(f.dto, 1),

          title: 'Corrected workshop title',
        },
      );

    expect(updated.status)
      .toBe('DRAFT');

    expect(updated.revision)
      .toBe(2);

    expect(updated.approvalRound)
      .toBe(1);

    expect(updated.submittedAt)
      .toBeNull();

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,

          status: 'PENDING',
        },
      }),
    ).toBe(0);
  });

  it('prevents stale staff approval after the organizer edits a pending proposal', async () => {
    const f = await submittedFixture();

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 1),

        title: 'Updated pending proposal',
      },
    );

    await expect(
      f.approvals.decide(
        f.event.id,

        f.reviewer.account.id,

        f.decisionDto,

        'APPROVED',
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'STALE_EVENT_REVISION',
      }),
    });
  });

  it('serializes a concurrent organizer edit and final staff approval', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    const results =
      await Promise.allSettled([
        service.saveEvent(
          f.event.id,

          f.admin.account.id,

          {
            ...saveDto(f.dto, 1),

            title: 'Concurrent proposal edit',
          },
        ),

        f.approvals.decide(
          f.event.id,

          f.admin.deanship.id,

          f.decisionDto,

          'APPROVED',
        ),
      ]);

    expect(
      results.filter(
        result =>
          result.status === 'fulfilled',
      ),
    ).toHaveLength(1);

    const rejected =
      results.find(
        result =>
          result.status === 'rejected',
      );

    expect(rejected)
      .toBeDefined();

    if (rejected?.status === 'rejected') {
      expect(rejected.reason)
        .toMatchObject({
          status: 409,
        });
    }

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    if (stored.status === 'PUBLISHED') {
      expect(stored.revision)
        .toBe(1);

      expect(stored.title)
        .toBe(f.dto.title);

      expect(stored.publishedAt)
        .not.toBeNull();
    } else {
      expect(stored.status)
        .toBe('PENDING_APPROVAL');

      expect(stored.revision)
        .toBe(2);

      expect(stored.approvalRound)
        .toBe(2);

      expect(stored.title)
        .toBe('Concurrent proposal edit');

      expect(stored.publishedAt)
        .toBeNull();

      expect(
        await prisma.eventApproval.count({
          where: {
            eventId: f.event.id,

            round: 2,

            status: 'APPROVED',
          },
        }),
      ).toBe(0);
    }
  });
});

describe('Approval queues and history', () => {
  function readService() {
    return new EventApprovalReadService(
      prisma,

      adminService,
    );
  }

  const query = {
    page: 1,

    limit: 100,
  };

  it('returns a pending proposal to its assigned supervisor', async () => {
    const f = await submittedFixture();

    const result =
      await readService().findPendingApprovals(
        f.reviewer.account.id,

        query,
      );

    expect(result.total)
      .toBe(1);

    expect(result.items[0])
      .toMatchObject({
        expectedRevision: 1,

        expectedRound: 1,

        reviewerType: 'SUPERVISOR',

        canApprove: true,

        canReject: true,

        blockers: [],

        event: {
          id: f.event.id,
        },
      });
  });

  it('does not return another supervisor assigned proposal', async () => {
    const first = await submittedFixture();

    const second = await submittedFixture();

    const result =
      await readService().findPendingApprovals(
        first.reviewer.account.id,

        query,
      );

    expect(
      result.items.map(
        item => item.event.id,
      ),
    ).toContain(first.event.id);

    expect(
      result.items.map(
        item => item.event.id,
      ),
    ).not.toContain(second.event.id);
  });

  it('removes a completed approval from the supervisor pending queue', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    const pending =
      await readService().findPendingApprovals(
        f.reviewer.account.id,

        query,
      );

    expect(pending.total)
      .toBe(0);

    const history =
      await readService().findMyDecisions(
        f.reviewer.account.id,

        query,
      );

    expect(history.total)
      .toBe(1);

    expect(history.items[0])
      .toMatchObject({
        eventId: f.event.id,

        status: 'APPROVED',

        revision: 1,

        round: 1,
      });
  });

  it('preserves the original proposal in staff decision history after editing', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 1),

        title: 'Updated proposal for history test',
      },
    );

    const history =
      await readService().findMyDecisions(
        f.reviewer.account.id,

        query,
      );

    expect(history.total)
      .toBe(1);

    expect(history.items[0])
      .toMatchObject({
        status: 'APPROVED',

        revision: 1,

        round: 1,

        isCurrent: false,

        proposalSnapshot: {
          title: f.dto.title,
        },
      });

    expect(history.items[0].supersededAt)
      .not.toBeNull();

    const pending =
      await readService().findPendingApprovals(
        f.reviewer.account.id,

        query,
      );

    expect(pending.total)
      .toBe(1);

    expect(pending.items[0])
      .toMatchObject({
        expectedRevision: 2,

        expectedRound: 2,
      });
  });

  it('excludes obsolete assignments from a former supervisor pending queue', async () => {
    const f = await submittedFixture();

    await createSupervisor([
      f.club.id,
    ]);

    const pending =
      await readService().findPendingApprovals(
        f.reviewer.account.id,

        query,
      );

    expect(pending.total)
      .toBe(0);
  });

  it('shows rejection explanations to the organizer', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      {
        ...f.decisionDto,

        note: 'Please correct the event schedule.',
      },

      'REJECTED',
    );

    const history =
      await readService()
        .findEventApprovalHistory(
          f.event.id,

          f.admin.account.id,
        );

    expect(history.approvals)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            status: 'REJECTED',

            note:
              'Please correct the event schedule.',
          }),

          expect.objectContaining({
            status: 'SUPERSEDED',
          }),
        ]),
      );
  });

  it('prevents unrelated students from reading event approval history', async () => {
    const f = await submittedFixture();

    const student = await createStudent();

    await expect(
      readService().findEventApprovalHistory(
        f.event.id,

        student.account.id,
      ),
    ).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('prevents club administrators from accessing staff approval queues', async () => {
    const f = await submittedFixture();

    await expect(
      readService().findPendingApprovals(
        f.admin.account.id,

        query,
      ),
    ).rejects.toThrow(
      ForbiddenException,
    );

    await expect(
      readService().findMyDecisions(
        f.admin.account.id,

        query,
      ),
    ).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('does not include another staff member decisions in personal history', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

    const supervisorHistory =
      await readService().findMyDecisions(
        f.reviewer.account.id,

        query,
      );

    expect(supervisorHistory.total)
      .toBe(0);

    const deanshipHistory =
      await readService().findMyDecisions(
        f.admin.deanship.id,

        query,
      );

    expect(deanshipHistory.total)
      .toBe(1);

    expect(deanshipHistory.items[0])
      .toMatchObject({
        eventId: f.event.id,

        reviewerType: 'DEANSHIP',

        status: 'APPROVED',
      });
  });

  it('does not expose pending reviews for published events', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

    const pending =
      await readService().findPendingApprovals(
        f.reviewer.account.id,

        query,
      );

    expect(pending.total)
      .toBe(0);

    const history =
      await readService()
        .findEventApprovalHistory(
          f.event.id,

          f.admin.account.id,
        );

    expect(history.status)
      .toBe('PUBLISHED');

    expect(history.approvals)
      .toHaveLength(2);

    expect(
      history.approvals.every(
        item => item.status === 'APPROVED',
      ),
    ).toBe(true);
  });
});

describe('Approval workflow hardening', () => {
  it('preserves existing approvals when submission is retried without reviewer changes', async () => {
    const f = await submittedFixture();

    const first =
      await f.approvals.decide(
        f.event.id,
        f.reviewer.account.id,
        f.decisionDto,
        'APPROVED',
      );

    const retried =
      await service.submitEvent(
        f.event.id,
        f.admin.account.id,
        1,
      );

    expect(retried.approvalRound)
      .toBe(1);

    expect(retried.revision)
      .toBe(1);

    expect(retried.status)
      .toBe('PENDING_APPROVAL');

    const stored =
      await prisma.eventApproval.findUniqueOrThrow({
        where: {
          id: first.decision.id,
        },
      });

    expect(stored.status)
      .toBe('APPROVED');

    expect(stored.supersededAt)
      .toBeNull();

    expect(stored.decidedAt)
      .toEqual(first.decision.decidedAt);

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(2);
  });

  it('allows the organizer to refresh a round after supervisor reassignment', async () => {
    const f = await submittedFixture();

    const replacement =
      await createSupervisor([
        f.club.id,
      ]);

    const refreshed =
      await service.submitEvent(
        f.event.id,
        f.admin.account.id,
        1,
      );

    expect(refreshed.status)
      .toBe('PENDING_APPROVAL');

    expect(refreshed.approvalRound)
      .toBe(2);

    expect(refreshed.revision)
      .toBe(1);

    const current =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,
          round: 2,
        },
      });

    expect(current)
      .toHaveLength(2);

    expect(current)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            reviewerAccountId:
              replacement.account.id,

            status: 'PENDING',
          }),
        ]),
      );

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,
          round: 1,
          status: 'SUPERSEDED',
        },
      }),
    ).toBe(2);
  });

  it('allows the organizer to recover a round blocked by a missing supervisor', async () => {
    const f = await submittedFixture();

    await prisma.club.update({
      where: {
        id: f.club.id,
      },

      data: {
        supervisorId: null,
      },
    });

    const blocked =
      await service.submitEvent(
        f.event.id,
        f.admin.account.id,
        1,
      );

    expect(blocked.status)
      .toBe('AWAITING_COLLABORATORS');

    expect(blocked.submittedAt)
      .not.toBeNull();

    expect(blocked.publishedAt)
      .toBeNull();

    await createSupervisor([
      f.club.id,
    ]);

    const recovered =
      await service.submitEvent(
        f.event.id,
        f.admin.account.id,
        1,
      );

    expect(recovered.status)
      .toBe('PENDING_APPROVAL');

    expect(recovered.approvalRound)
      .toBe(2);
  });

  it('prevents a former supervisor from reading an obsolete undecided review', async () => {
    const f = await submittedFixture();

    await createSupervisor([
      f.club.id,
    ]);

    const reader =
      new EventApprovalReadService(
        prisma,
        adminService,
      );

    await expect(
      reader.findEventApprovalHistory(
        f.event.id,
        f.reviewer.account.id,
      ),
    ).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('preserves a former supervisor actual historical decision', async () => {
    const f = await submittedFixture();

    const approved =
      await f.approvals.decide(
        f.event.id,
        f.reviewer.account.id,
        f.decisionDto,
        'APPROVED',
      );

    await createSupervisor([
      f.club.id,
    ]);

    await service.submitEvent(
      f.event.id,
      f.admin.account.id,
      1,
    );

    const reader =
      new EventApprovalReadService(
        prisma,
        adminService,
      );

    const history =
      await reader.findEventApprovalHistory(
        f.event.id,
        f.reviewer.account.id,
      );

    expect(history.approvals)
      .toHaveLength(1);

    expect(history.approvals[0])
      .toMatchObject({
        id: approved.decision.id,

        status: 'APPROVED',

        isCurrent: false,
      });

    expect(
      history.approvals[0].supersededAt,
    ).not.toBeNull();
  });

  it('preserves repeated collaboration acceptance after automatic approval resumption', async () => {
    const f = await fixture();

    const target = await createClub();

    const collaborator =
      await createAdmin(target.id);

    await createSupervisor([
      f.club.id,
      target.id,
    ]);

    await service.inviteClub(
      f.event.id,
      f.admin.account.id,
      {
        clubId: target.id,
        expectedRevision: 1,
      },
    );

    await service.respondToInvitation(
      f.event.id,
      target.id,
      collaborator.account.id,
      2,
      'ACCEPTED',
    );

    await service.submitEvent(
      f.event.id,
      f.admin.account.id,
      2,
    );

    await service.saveEvent(
      f.event.id,
      f.admin.account.id,
      {
        ...saveDto(f.dto, 2),

        title: 'Revised collaborative proposal',
      },
    );

    const accepted =
      await service.respondToInvitation(
        f.event.id,
        target.id,
        collaborator.account.id,
        3,
        'ACCEPTED',
      );

    const repeated =
      await service.respondToInvitation(
        f.event.id,
        target.id,
        collaborator.account.id,
        3,
        'ACCEPTED',
      );

    expect(repeated.status)
      .toBe('PENDING_APPROVAL');

    expect(repeated.approvalRound)
      .toBe(2);

    expect(repeated.revision)
      .toBe(3);

    expect(repeated.collaborators[0])
      .toEqual(accepted.collaborators[0]);

    expect(
      await prisma.eventApproval.count({
        where: {
          eventId: f.event.id,
          round: 2,
        },
      }),
    ).toBe(2);
  });
});
describe('Sprint 8E - Public event visibility', () => {
  async function publishedFixture() {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

    return f;
  }
it('returns derived registration state and canonical prices for published events', async () => {
  const f = await publishedFixture();

  const storedEvent =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },

      select: {
        capacity: true,
      },
    });

  const confirmedAttendeeCount =
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        participationType: 'ATTENDEE',

        status: 'CONFIRMED',
      },
    });

  // Verify the fixture independently.
  expect(storedEvent.capacity).toBe(50);

  expect(confirmedAttendeeCount).toBe(0);

  const result =
    await publicService.findOne(
      f.event.id,
    );

  expect(result).toMatchObject({
    id: f.event.id,

    status: 'PUBLISHED',

    period: 'upcoming',

    registrationState: 'OPEN',

    memberFee: '10.00',

    nonMemberFee: '20.00',

    capacity: 50,

    confirmedAttendeeCount: 0,

    remainingSeats: 50,

    seatsLeft: 50,

    frozen: false,
  });
});

  it('excludes private workflow information from public responses', async () => {
    const f =
      await publishedFixture();

    const result =
      await publicService.findOne(
        f.event.id,
      );

    for (const property of [
      'meetingLink',

      'revision',

      'approvalRound',

      'approvals',

      'createdByAccountId',

      'legacyReviewNote',

      'legacyHistorical',
    ]) {
      expect(result)
        .not.toHaveProperty(
          property,
        );
    }
  });

  it('hides upcoming events when the organizer archives', async () => {
    const f =
      await publishedFixture();

    await prisma.club.update({
      where: {
        id: f.club.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    await expect(
      publicService.findOne(
        f.event.id,
      ),
    ).rejects.toThrow(
      NotFoundException,
    );

    const result =
      await publicService.findAll({
        clubId: f.club.id,
      });

    expect(result)
      .toEqual([]);
  });

  it('retains historical published events after organizer archival', async () => {
    const f =
      await publishedFixture();

    const historical =
      new Date(
        Date.now() - 2 * DAY_MS,
      );

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        startsAt: historical,

        startDate: historical,

        endsAt: historical,

        endDate: historical,
      },
    });

    await prisma.club.update({
      where: {
        id: f.club.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    const result =
      await publicService.findOne(
        f.event.id,
      );

    expect(result.period)
      .toBe('past');

    expect(result.registrationState)
      .toBe('CLOSED');
  });

  it('returns accepted collaborating clubs and hides upcoming events when a collaborator archives', async () => {
    const f = await fixture();

    const target =
      await createClub();

    const targetAdmin =
      await createAdmin(target.id);

    const reviewer =
      await createSupervisor([
        f.club.id,

        target.id,
      ]);

    await service.inviteClub(
      f.event.id,

      f.admin.account.id,

      {
        clubId: target.id,

        expectedRevision: 1,
      },
    );

    await service.respondToInvitation(
      f.event.id,

      target.id,

      targetAdmin.account.id,

      2,

      'ACCEPTED',
    );

    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      2,
    );

    const approvals =
      new EventApprovalService(
        prisma,
        createOrganizerParticipationService(),
      );

    const dto = {
      expectedRevision: 2,

      expectedRound: 1,
    };

    await approvals.decide(
      f.event.id,

      reviewer.account.id,

      dto,

      'APPROVED',
    );

    await approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      dto,

      'APPROVED',
    );

    const result =
      await publicService.findOne(
        f.event.id,
      );

    expect(result.collaborators)
      .toEqual([
        expect.objectContaining({
          id: target.id,

          name: target.name,
        }),
      ]);

    expect(result.collaborators[0])
      .not.toHaveProperty(
        'acceptedRevision',
      );

    const clubEvents =
      await publicService.findAll({
        clubId: target.id,
      });

    expect(
      clubEvents.map(item => item.id),
    ).toContain(f.event.id);

    await prisma.club.update({
      where: {
        id: target.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    await expect(
      publicService.findOne(
        f.event.id,
      ),
    ).rejects.toThrow(
      NotFoundException,
    );
  });

  it('supports public category and club filtering', async () => {
    const f =
      await publishedFixture();

    const result =
      await publicService.findAll({
        clubId: f.club.id,

        category: 'WORKSHOP',

        period: 'upcoming',
      });

    expect(result)
      .toHaveLength(1);

    expect(result[0].id)
      .toBe(f.event.id);

    const unmatched =
      await publicService.findAll({
        clubId: f.club.id,

        category: 'SOCIAL',
      });

    expect(unmatched)
      .toEqual([]);
  });

  it('rejects invalid calendar date filters', async () => {
    await expect(
      publicService.findAll({
        from: '2026-02-30',
      }),
    ).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects reversed public date ranges', async () => {
    await expect(
      publicService.findAll({
        from: '2027-01-01',

        to: '2026-01-01',
      }),
    ).rejects.toThrow(
      BadRequestException,
    );
  });

  it('requires public pagination parameters together', async () => {
    await expect(
      publicService.findAll({
        page: 1,
      }),
    ).rejects.toThrow(
      BadRequestException,
    );
  });

describe('Personalized eligibility API logic', () => {

  async function createOrdinaryMember(
  clubId: string,
) {
  const student = await createStudent();

  const now = Date.now();

  await prisma.membership.create({
    data: {
      clubId,

      studentId: student.student.id,

      activatedAt:
        new Date(now - DAY_MS),

      expiresAt:
        new Date(now + 365 * DAY_MS),
    },
  });

  return student;
}

  function eligibilityService() {
    return new EventEligibilityService(
  prisma,
)
  }

  it('returns the personalized member price and open registration state', async () => {
    const f =
      await publishedFixture();

      const student =
  await createOrdinaryMember(
    f.club.id,
  );

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(quote)
      .toMatchObject({
        eventId: f.event.id,

  eligible: true,

  isMember: true,

  isOrganizer: false,

  tier: 'MEMBER',

  amount: '10.00',

  currency: 'ILS',

  registrationState: 'OPEN',

  canRegister: true,
      });
  });

  it('returns closed registration without changing academic or membership eligibility', async () => {
    const f =
      await publishedFixture();


      const student =
  await createOrdinaryMember(
    f.club.id,
  );

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        registrationDeadlineAt:
          new Date(
            Date.now() - 60000,
          ),
      },
    });

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(quote)
      .toMatchObject({
        eligible: true,

  isMember: true,

  isOrganizer: false,

  tier: 'MEMBER',

  amount: '10.00',

  registrationState: 'CLOSED',

  canRegister: false,
      });
  });

  it('returns NOT_REQUIRED for an informational event', async () => {
    const f = await fixture();

    const reviewer =
      await createSupervisor([
        f.club.id,
      ]);

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 1),

        registrationOpen: false,

        registrationDeadlineAt: null,

        capacity: null,

        eligibility: 'ALL_STUDENTS',

        eligibleFacultyIds: [],

        eligibleMajorIds: [],

        isFree: true,

        memberFee: '0.00',

        nonMemberFee: '0.00',

        issuesCertificate: false,
      },
    );

    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      2,
    );

    const approvals =
     new EventApprovalService(
        prisma,
        createOrganizerParticipationService(),
      )

    const dto = {
      expectedRevision: 2,

      expectedRound: 1,
    };

    await approvals.decide(
      f.event.id,

      reviewer.account.id,

      dto,

      'APPROVED',
    );

    await approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      dto,

      'APPROVED',
    );

    const student =
      await createStudent();

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(quote)
      .toMatchObject({
        eligible: true,

        amount: '0.00',

        registrationState:
          'NOT_REQUIRED',

        canRegister: false,
      });
  });

  it('does not expose quotes for upcoming events hidden by organizer archival', async () => {
    const f =
      await publishedFixture();

    await prisma.club.update({
      where: {
        id: f.club.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    await expect(
      eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        ),
    ).rejects.toThrow(
      NotFoundException,
    );
  });

  it('keeps historical event eligibility readable after organizer archival', async () => {
    const f =
      await publishedFixture();

    const historicalStart =
      new Date(
        Date.now() - 2 * DAY_MS,
      );

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        startsAt:
          historicalStart,

        startDate:
          historicalStart,
      },
    });

    await prisma.club.update({
      where: {
        id: f.club.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        );

    expect(quote.eventId)
      .toBe(f.event.id);

    expect(quote.registrationState)
      .toBe('CLOSED');

    expect(quote.canRegister)
      .toBe(false);
  });

  it('does not disclose an eligibility quote for a pending approval event', async () => {
    const f =
      await submittedFixture();

    await expect(
      eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        ),
    ).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns both restriction reasons when a student fails academic and membership requirements', async () => {
    const f =
      await publishedFixture();

    const student =
      await createStudent();

    await prisma.event.update({
      where: {
        id: f.event.id,
      },

      data: {
        eligibility:
          'CLUB_MEMBERS',

        nonMemberFee:
          '0.00',
      },
    });

    await prisma.eventEligibleFaculty.create({
      data: {
        eventId: f.event.id,

        facultyId:
          f.admin.faculty.id,
      },
    });

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          student.account.id,
        );

    expect(quote.eligible)
      .toBe(false);

    expect(quote.reasons)
      .toHaveLength(2);

    expect(quote.reasons)
      .toEqual(
        expect.arrayContaining([
          'ACADEMIC_RESTRICTION',

          'MEMBERSHIP_REQUIRED',
        ]),
      );

    expect(quote.amount)
      .toBeNull();

    expect(quote.tier)
      .toBeNull();

    expect(quote.registrationState)
      .toBe('OPEN');
  });

  it('does not grant a student price quote to a staff account', async () => {
    const f =
      await publishedFixture();

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.reviewer.account.id,
        );

    expect(quote)
      .toMatchObject({
        eligible: false,

        reasons: [
          'INACTIVE_ACCOUNT',
        ],

        amount: null,

        tier: null,

        canRegister: false,
      });
  });

  it('does not expose private event or membership information through the eligibility response', async () => {
    const f =
      await publishedFixture();

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        );

    expect(
  Object.keys(quote).sort(),
).toEqual(
  [
    'eventId',

    'eligible',

    'reasons',

    'isMember',

    'isOrganizer',

    'tier',

    'amount',

    'currency',

    'registrationState',

    'canRegister',

    'availability',

    'ownRegistration',

    'registeredRevision',
  ].sort(),
);

expect(quote)
  .not.toHaveProperty(
    'eligibilitySnapshot',
  );

expect(quote)
  .not.toHaveProperty(
    'meetingLink',
  );

expect(quote)
  .not.toHaveProperty(
    'qualifyingMemberships',
  );

expect(quote)
  .not.toHaveProperty(
    'organizerMembershipIds',
  );
  });

  it('does not create registrations or modify the event when calculating eligibility', async () => {
    const f =
      await publishedFixture();

      const registrationsBefore =
  await prisma.eventRegistration.findMany({
    where: {
      eventId: f.event.id,
    },

    orderBy: {
      id: 'asc',
    },
  });

    const before =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    await Promise.all([
      eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        ),

      eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        ),
    ]);

    const after =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    expect(after)
      .toEqual(before);

   const registrationsAfter =
  await prisma.eventRegistration.findMany({
    where: {
      eventId: f.event.id,
    },

    orderBy: {
      id: 'asc',
    },
  });

expect(registrationsAfter)
  .toEqual(registrationsBefore);
  });
});

it('hides an ongoing published event after organizer archival and restores it after reactivation', async () => {
  const f = await publishedFixture();

  const now = Date.now();

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      startsAt: new Date(
        now - 60 * 60 * 1000,
      ),

      endsAt: new Date(
        now + 60 * 60 * 1000,
      ),
    },
  });

  const ongoing =
    await publicService.findOne(
      f.event.id,
    );

  expect(ongoing.period)
    .toBe('past');

  await prisma.club.update({
    where: {
      id: f.club.id,
    },

    data: {
      status: 'ARCHIVED',
    },
  });

  await expect(
    publicService.findOne(
      f.event.id,
    ),
  ).rejects.toThrow(
    NotFoundException,
  );

  const hidden =
    await publicService.findAll({
      clubId: f.club.id,
    });

  expect(hidden)
    .toEqual([]);

  const eligibility =
   new EventEligibilityService(
  prisma,
)

  await expect(
    eligibility.getStudentEligibility(
      f.event.id,

      f.admin.account.id,
    ),
  ).rejects.toThrow(
    NotFoundException,
  );

  await prisma.club.update({
    where: {
      id: f.club.id,
    },

    data: {
      status: 'ACTIVE',
    },
  });

  const restored =
    await publicService.findOne(
      f.event.id,
    );

  expect(restored.id)
    .toBe(f.event.id);
});

it('restores historical visibility when an archived club event reaches its end', async () => {
  const f = await publishedFixture();

  const now = Date.now();

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      startsAt: new Date(
        now - 2 * 60 * 60 * 1000,
      ),

      endsAt: new Date(
        now + 60 * 60 * 1000,
      ),
    },
  });

  await prisma.club.update({
    where: {
      id: f.club.id,
    },

    data: {
      status: 'ARCHIVED',
    },
  });

  await expect(
    publicService.findOne(
      f.event.id,
    ),
  ).rejects.toThrow(
    NotFoundException,
  );

  await prisma.event.update({
    where: {
      id: f.event.id,
    },

    data: {
      endsAt: new Date(
        now - 60 * 60 * 1000,
      ),
    },
  });

  const historical =
    await publicService.findOne(
      f.event.id,
    );

  expect(historical)
    .toMatchObject({
      id: f.event.id,

      status: 'PUBLISHED',

      period: 'past',

      registrationState: 'CLOSED',
    });
});
});
describe('Sprint 8E - Published meeting-link updates', () => {
  async function publishedOnlineFixture() {
    const f = await fixture();

    const reviewer =
      await createSupervisor([
        f.club.id,
      ]);

    await service.saveEvent(
      f.event.id,

      f.admin.account.id,

      {
        ...saveDto(f.dto, 1),

        deliveryMode: 'ONLINE',

        location: 'Google Meet',

        meetingLink: null,
      },
    );

    await service.submitEvent(
      f.event.id,

      f.admin.account.id,

      2,
    );

    const approvals =
      new EventApprovalService(
        prisma,
        createOrganizerParticipationService(),
      );

    const decisionDto = {
      expectedRevision: 2,

      expectedRound: 1,
    };

    await approvals.decide(
      f.event.id,

      reviewer.account.id,

      decisionDto,

      'APPROVED',
    );

    await approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      decisionDto,

      'APPROVED',
    );

    const published =
      await service.findManagedEvent(
        f.event.id,

        f.admin.account.id,
      );

    return {
      ...f,

      reviewer,

      published,

      linkDto: {
        expectedRevision:
          published.revision,

        expectedUpdatedAt:
          published.updatedAt.toISOString(),

        meetingLink:
          'https://meet.google.com/test-meeting',
      },
    };
  }

  it('allows the organizer to add a meeting link to a published online event', async () => {
    const f =
      await publishedOnlineFixture();

    expect(
      f.published.permissions
        .canUpdateMeetingLink,
    ).toBe(true);

    const updated =
      await service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        f.linkDto,
      );

    expect(updated)
      .toMatchObject({
        status: 'PUBLISHED',

        meetingLink:
          f.linkDto.meetingLink,

        revision: 2,

        approvalRound: 1,
      });

    expect(updated.publishedAt)
      .toEqual(
        f.published.publishedAt,
      );

    expect(
      updated.updatedAt.getTime(),
    ).toBeGreaterThan(
      f.published.updatedAt.getTime(),
    );
  });

  it('preserves approval records and snapshots after updating the meeting link', async () => {
    const f =
      await publishedOnlineFixture();

    const before =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,
        },

        orderBy: {
          id: 'asc',
        },
      });

    await service.updateMeetingLink(
      f.event.id,

      f.admin.account.id,

      f.linkDto,
    );

    const after =
      await prisma.eventApproval.findMany({
        where: {
          eventId: f.event.id,
        },

        orderBy: {
          id: 'asc',
        },
      });

    expect(after)
      .toEqual(before);

    expect(after)
      .toHaveLength(2);

    expect(
      after.every(
        item =>
          item.status === 'APPROVED',
      ),
    ).toBe(true);
  });

  it('allows replacing and clearing a meeting link', async () => {
    const f =
      await publishedOnlineFixture();

    const added =
      await service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        f.linkDto,
      );

    const replaced =
      await service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          expectedRevision: 2,

          expectedUpdatedAt:
            added.updatedAt.toISOString(),

          meetingLink:
            'https://example.com/new-meeting',
        },
      );

    expect(replaced.meetingLink)
      .toBe(
        'https://example.com/new-meeting',
      );

    const cleared =
      await service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          expectedRevision: 2,

          expectedUpdatedAt:
            replaced.updatedAt.toISOString(),

          meetingLink: null,
        },
      );

    expect(cleared.meetingLink)
      .toBeNull();

    expect(cleared.revision)
      .toBe(2);

    expect(cleared.approvalRound)
      .toBe(1);
  });

  it('preserves the timestamp when the meeting link is unchanged', async () => {
    const f =
      await publishedOnlineFixture();

    const first =
      await service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        f.linkDto,
      );

    const repeated =
      await service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          ...f.linkDto,

          expectedUpdatedAt:
            first.updatedAt.toISOString(),
        },
      );

    expect(repeated.updatedAt)
      .toEqual(first.updatedAt);

    expect(repeated.meetingLink)
      .toEqual(first.meetingLink);
  });

  it('rejects unsafe meeting-link URL schemes and embedded credentials', async () => {
    const f =
      await publishedOnlineFixture();

    const invalidLinks = [
      'http://example.com/meeting',

      'javascript:alert(1)',

      'data:text/html,example',

      'https://user:password@example.com',

      'not-a-url',
    ];

    for (const meetingLink of invalidLinks) {
      await expect(
        service.updateMeetingLink(
          f.event.id,

          f.admin.account.id,

          {
            ...f.linkDto,

            meetingLink,
          },
        ),
      ).rejects.toThrow(
        BadRequestException,
      );
    }

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    expect(stored.meetingLink)
      .toBeNull();

    expect(stored.updatedAt)
      .toEqual(
        f.published.updatedAt,
      );
  });

  it('rejects meeting-link updates for published in-person events', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,

      f.reviewer.account.id,

      f.decisionDto,

      'APPROVED',
    );

    await f.approvals.decide(
      f.event.id,

      f.admin.deanship.id,

      f.decisionDto,

      'APPROVED',
    );

    const published =
      await service.findManagedEvent(
        f.event.id,

        f.admin.account.id,
      );

    expect(
      published.permissions
        .canUpdateMeetingLink,
    ).toBe(false);

    await expect(
      service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          expectedRevision:
            published.revision,

          expectedUpdatedAt:
            published.updatedAt.toISOString(),

          meetingLink:
            'https://example.com/meeting',
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'MEETING_LINK_NOT_EDITABLE',
      }),
    });
  });

  it('rejects the dedicated meeting-link operation for unpublished proposals', async () => {
    const f = await fixture();

    const draft =
      await service.saveEvent(
        f.event.id,

        f.admin.account.id,

        {
          ...saveDto(f.dto, 1),

          deliveryMode: 'ONLINE',

          location: 'Google Meet',
        },
      );

    await expect(
      service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          expectedRevision:
            draft.revision,

          expectedUpdatedAt:
            draft.updatedAt.toISOString(),

          meetingLink:
            'https://example.com/meeting',
        },
      ),
    ).rejects.toThrow(
      ConflictException,
    );
  });

  it('prevents unauthorized accounts from changing published meeting links', async () => {
    const f =
      await publishedOnlineFixture();

    const student =
      await createStudent();

    const otherClub =
      await createClub();

    const otherAdmin =
      await createAdmin(
        otherClub.id,
      );

    for (const accountId of [
      student.account.id,

      otherAdmin.account.id,

      f.reviewer.account.id,

      f.admin.deanship.id,
    ]) {
      await expect(
        service.updateMeetingLink(
          f.event.id,

          accountId,

          f.linkDto,
        ),
      ).rejects.toThrow(
        ForbiddenException,
      );
    }
  });

  it('rejects meeting-link changes after an event has ended', async () => {
    const f =
      await publishedOnlineFixture();

    const ended =
      await prisma.event.update({
        where: {
          id: f.event.id,
        },

        data: {
          startsAt:
            new Date(
              Date.now() - 2 * DAY_MS,
            ),

          endsAt:
            new Date(
              Date.now() - DAY_MS,
            ),
        },
      });

    await expect(
      service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          ...f.linkDto,

          expectedUpdatedAt:
            ended.updatedAt.toISOString(),
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'MEETING_LINK_NOT_EDITABLE',
      }),
    });
  });

  it('rejects outdated meeting-link update timestamps', async () => {
    const f =
      await publishedOnlineFixture();

    await service.updateMeetingLink(
      f.event.id,

      f.admin.account.id,

      f.linkDto,
    );

    await expect(
      service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          ...f.linkDto,

          meetingLink:
            'https://example.com/stale-update',
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'STALE_EVENT_UPDATE',
      }),
    });

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    expect(stored.meetingLink)
      .toBe(
        f.linkDto.meetingLink,
      );
  });

  it('rejects an outdated event revision', async () => {
    const f =
      await publishedOnlineFixture();

    await expect(
      service.updateMeetingLink(
        f.event.id,

        f.admin.account.id,

        {
          ...f.linkDto,

          expectedRevision: 1,
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: expect.objectContaining({
        code: 'STALE_EVENT_REVISION',
      }),
    });
  });

  it('prevents concurrent administrators from overwriting each other meeting-link updates', async () => {
    const f =
      await publishedOnlineFixture();

    const secondAdmin =
      await createAdmin(
        f.club.id,

        'SECOND_ADMIN',
      );

    const results =
      await Promise.allSettled([
        service.updateMeetingLink(
          f.event.id,

          f.admin.account.id,

          {
            ...f.linkDto,

            meetingLink:
              'https://example.com/meeting-one',
          },
        ),

        service.updateMeetingLink(
          f.event.id,

          secondAdmin.account.id,

          {
            ...f.linkDto,

            meetingLink:
              'https://example.com/meeting-two',
          },
        ),
      ]);

    const successful =
      results.filter(
        item =>
          item.status === 'fulfilled',
      );

    const rejected =
      results.filter(
        item =>
          item.status === 'rejected',
      );

    expect(successful)
      .toHaveLength(1);

    expect(rejected)
      .toHaveLength(1);

    expect(rejected[0].reason)
      .toMatchObject({
        status: 409,

        response: expect.objectContaining({
          code: 'STALE_EVENT_UPDATE',
        }),
      });

    const stored =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: f.event.id,
        },
      });

    expect(stored.meetingLink)
      .toBe(
        successful[0].value.meetingLink,
      );

    expect(stored.revision)
      .toBe(2);
  });

  it('never exposes an updated meeting link through public events or eligibility quotes', async () => {
    const f =
      await publishedOnlineFixture();

    await service.updateMeetingLink(
      f.event.id,

      f.admin.account.id,

      f.linkDto,
    );

    const detail =
      await publicService.findOne(
        f.event.id,
      );

    expect(detail)
      .not.toHaveProperty(
        'meetingLink',
      );

    const list =
      await publicService.findAll({
        clubId: f.club.id,
      });

    expect(list)
      .toHaveLength(1);

    expect(list[0])
      .not.toHaveProperty(
        'meetingLink',
      );

    const eligibility =
      new EventEligibilityService(
        prisma,
      );

    const quote =
      await eligibility.getStudentEligibility(
        f.event.id,

        f.admin.account.id,
      );

    expect(quote)
      .not.toHaveProperty(
        'meetingLink',
      );

    expect(
      JSON.stringify(quote),
    ).not.toContain(
      f.linkDto.meetingLink,
    );
  });
});

describe('Sprint 8E - Management permissions and blockers', () => {
  it('reports a missing supervisor as a submission blocker', async () => {
    const f = await fixture();

    const result =
      await service.findManagedEvent(
        f.event.id,
        f.admin.account.id,
      );

    expect(result.blockers)
      .toContain(
        `SUPERVISOR_REQUIRED:${f.club.id}`,
      );

    expect(
      result.permissions.canSubmit,
    ).toBe(false);

    expect(
      result.permissions.canEdit,
    ).toBe(true);
  });

  it('enables submission after the supervisor configuration is corrected', async () => {
    const f = await fixture();

    await createSupervisor([
      f.club.id,
    ]);

    const result =
      await service.findManagedEvent(
        f.event.id,
        f.admin.account.id,
      );

    expect(result.blockers)
      .toEqual([]);

    expect(
      result.permissions.canSubmit,
    ).toBe(true);
  });

  it('reports outstanding collaboration consent', async () => {
    const f = await fixture();

    const target = await createClub();

    await createSupervisor([
      f.club.id,
      target.id,
    ]);

    const invited =
      await service.inviteClub(
        f.event.id,
        f.admin.account.id,
        {
          clubId: target.id,
          expectedRevision: 1,
        },
      );

    expect(invited.blockers)
      .toContain(
        `COLLABORATION_PENDING:${target.id}`,
      );

    expect(
      invited.permissions.canSubmit,
    ).toBe(false);
  });

  it('allows an assigned supervisor to inspect and review a pending proposal', async () => {
    const f = await submittedFixture();

    const result =
      await service.findManagedEvent(
        f.event.id,
        f.reviewer.account.id,
      );

    expect(result.managementRole)
      .toBe('SUPERVISOR');

    expect(result.permissions)
      .toMatchObject({
        canEdit: false,

        canDelete: false,

        canSubmit: false,

        canRespond: false,

        canUpdateMeetingLink: false,

        canApprove: true,

        canReject: true,
      });
  });

  it('allows Deanship to inspect a pending proposal without organizer mutation permissions', async () => {
    const f = await submittedFixture();

    const result =
      await service.findManagedEvent(
        f.event.id,
        f.admin.deanship.id,
      );

    expect(result.managementRole)
      .toBe('DEANSHIP');

    expect(result.permissions)
      .toMatchObject({
        canEdit: false,

        canDelete: false,

        canSubmit: false,

        canRespond: false,

        canUpdateMeetingLink: false,

        canApprove: true,

        canReject: true,
      });
  });

  it('prevents unrelated supervisors from accessing management details', async () => {
    const f = await submittedFixture();

    const unrelatedClub =
      await createClub();

    const unrelated =
      await createSupervisor([
        unrelatedClub.id,
      ]);

    await expect(
      service.findManagedEvent(
        f.event.id,
        unrelated.account.id,
      ),
    ).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('removes decision permissions after the supervisor has approved', async () => {
    const f = await submittedFixture();

    await f.approvals.decide(
      f.event.id,
      f.reviewer.account.id,
      f.decisionDto,
      'APPROVED',
    );

    const result =
      await service.findManagedEvent(
        f.event.id,
        f.reviewer.account.id,
      );

    expect(
      result.permissions.canApprove,
    ).toBe(false);

    expect(
      result.permissions.canReject,
    ).toBe(false);

    expect(result.status)
      .toBe('PENDING_APPROVAL');
  });

  it('reports changed reviewer assignments and enables organizer recovery', async () => {
    const f = await submittedFixture();

    const replacement =
      await createSupervisor([
        f.club.id,
      ]);

    const organizer =
      await service.findManagedEvent(
        f.event.id,
        f.admin.account.id,
      );

    expect(organizer.blockers)
      .toContain(
        'REVIEWER_ASSIGNMENTS_CHANGED',
      );

    expect(
      organizer.permissions.canSubmit,
    ).toBe(true);

    const supervisor =
      await service.findManagedEvent(
        f.event.id,
        replacement.account.id,
      );

    expect(
      supervisor.permissions.canApprove,
    ).toBe(false);

    await expect(
      service.findManagedEvent(
        f.event.id,
        f.reviewer.account.id,
      ),
    ).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('does not give staff organizer mutation privileges', async () => {
    const f = await submittedFixture();

    for (const accountId of [
      f.reviewer.account.id,

      f.admin.deanship.id,
    ]) {
      await expect(
        service.saveEvent(
          f.event.id,
          accountId,
          {
            ...saveDto(f.dto, 1),

            title: 'Unauthorized staff edit',
          },
        ),
      ).rejects.toThrow(
        ForbiddenException,
      );
    }
  });

  it('returns reviewer display names without exposing supervisor account objects', async () => {
    const f = await submittedFixture();

    const result =
      await service.findManagedEvent(
        f.event.id,
        f.admin.account.id,
      );

    expect(result.currentApprovals)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            reviewerType: 'SUPERVISOR',

            reviewerDisplayName:
              f.reviewer.supervisor.fullName,
          }),

          expect.objectContaining({
            reviewerType: 'DEANSHIP',

            reviewerDisplayName:
              'Deanship of Student Affairs',
          }),
        ]),
      );

    expect(result.club.supervisor)
      .not.toHaveProperty('account');

    expect(
      JSON.stringify(result),
    ).not.toContain('passwordHash');
  });

  it('does not expose meeting links to pending or declined collaborators', async () => {
    const f = await fixture();

    const target = await createClub();

    const targetAdmin =
      await createAdmin(target.id);

    await service.saveEvent(
      f.event.id,
      f.admin.account.id,
      {
        ...saveDto(f.dto, 1),

        deliveryMode: 'ONLINE',

        location: 'Google Meet',

        meetingLink:
          'https://example.com/private-meeting',
      },
    );

    await service.inviteClub(
      f.event.id,
      f.admin.account.id,
      {
        clubId: target.id,

        expectedRevision: 2,
      },
    );

    const pending =
      await service.findManagedEvent(
        f.event.id,
        targetAdmin.account.id,
      );

    expect(pending.meetingLink)
      .toBeNull();

    expect(
      pending.permissions.canRespond,
    ).toBe(true);

    await service.respondToInvitation(
      f.event.id,
      target.id,
      targetAdmin.account.id,
      3,
      'DECLINED',
    );

    const declined =
      await service.findManagedEvent(
        f.event.id,
        targetAdmin.account.id,
      );

    expect(declined.meetingLink)
      .toBeNull();

    expect(
      declined.permissions.canRespond,
    ).toBe(false);
  });

  it('allows accepted collaborators to view meeting links without editing privileges', async () => {
    const f = await fixture();

    const target = await createClub();

    const targetAdmin =
      await createAdmin(target.id);

    await service.saveEvent(
      f.event.id,
      f.admin.account.id,
      {
        ...saveDto(f.dto, 1),

        deliveryMode: 'ONLINE',

        location: 'Google Meet',

        meetingLink:
          'https://example.com/shared-meeting',
      },
    );

    await service.inviteClub(
      f.event.id,
      f.admin.account.id,
      {
        clubId: target.id,

        expectedRevision: 2,
      },
    );

    await service.respondToInvitation(
      f.event.id,
      target.id,
      targetAdmin.account.id,
      3,
      'ACCEPTED',
    );

    const accepted =
      await service.findManagedEvent(
        f.event.id,
        targetAdmin.account.id,
      );

    expect(accepted.meetingLink)
      .toBe(
        'https://example.com/shared-meeting',
      );

    expect(accepted.permissions)
      .toMatchObject({
        canEdit: false,

        canSubmit: false,

        canUpdateMeetingLink: false,

        canApprove: false,

        canReject: false,
      });
  });
});
});
});
