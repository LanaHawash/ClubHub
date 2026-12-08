import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';




import { ConfigService } from '@nestjs/config';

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
  EventOrganizerReconcilerService,
} from '../src/modules/events/event-organizer-reconciler.service';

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

    prisma = new PrismaService();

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

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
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
      organizerClubId,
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

  createOrganizerParticipationService(),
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

 it('does not automatically register ordinary students when calculating eligibility', async () => {
  const f = await publishedFixture();

  const student = await createStudent();

  await eligibilityService()
    .getStudentEligibility(
      f.event.id,

      student.account.id,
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

    paymentStatus: 'NOT_REQUIRED',
  });

  expect(
    organizer.amountDue.toFixed(2),
  ).toBe('0.00');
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

  async function synchronize(eventId: string) {
    const organizerService =
      createOrganizerParticipationService();

    return prisma.$transaction(async tx => {
      await lockEventWithClubs(
        tx,

        eventId,
      );

      return organizerService.synchronizeOrganizers(
        tx,

        eventId,
      );
    });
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

    createOrganizerParticipationService(),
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

function createOrganizerReconciler() {
  return new EventOrganizerReconcilerService(
    prisma,

    createOrganizerParticipationService(),
  );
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

        createOrganizerParticipationService(),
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

  it('preserves organizer identity and history during repeated concurrent synchronization', async () => {
    const f = await submittedFixture();

    await publishEvent(f);

    const before =
      await getRegistration(
        f.event.id,

        f.admin.account.id,
      );

    await Promise.all([
      synchronize(f.event.id),

      synchronize(f.event.id),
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

  it('revokes organizer participation after the final qualifying appointment ends', async () => {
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

    expect(before.status)
      .toBe('CONFIRMED');

    await prisma.boardAppointment.update({
      where: {
        id: boardMember.appointment.id,
      },

      data: {
        endedAt: new Date(),
      },
    });

    await synchronize(f.event.id);

    const after =
      await getRegistration(
        f.event.id,

        boardMember.account.id,
      );

    expect(after).toMatchObject({
      id: before.id,

      generation: before.generation,

      participationType: 'ORGANIZER',

      status: 'CANCELLED',

      endReason: 'ORGANIZER_REVOKED',
    });

    expect(after.cancelledAt)
      .not.toBeNull();

    expect(
      await prisma.eventRegistrationHistory.count({
        where: {
          registrationId: before.id,

          kind: 'REVOKED',
        },
      }),
    ).toBe(1);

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

    const result =
      await synchronize(f.event.id);

    expect(result.synchronized)
      .toBe(false);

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

  it('converts a confirmed free attendee into an organizer and releases the seat', async () => {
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

    await prisma.membership.create({
      data: {
        clubId: f.club.id,

        studentId: student.student.id,

        activatedAt:
          new Date(Date.now() - DAY_MS),

        expiresAt:
          new Date(Date.now() + 300 * DAY_MS),
      },
    });

    await prisma.boardAppointment.create({
      data: {
        clubId: f.club.id,

        studentId: student.student.id,

        position: `Board Member ${suffix()}`,

        startDate: getLocalBoardDate(
          new Date(),
        ),

        endDate: getLocalBoardDate(
          new Date(Date.now() + 90 * DAY_MS),
        ),
      },
    });

    await synchronize(f.event.id);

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

  await grantBoardQualification(
    f.club.id,

    student.student.id,
  );

  await synchronize(f.event.id);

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
    synchronize(f.event.id),

    synchronize(f.event.id),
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

  await grantBoardQualification(
    f.club.id,

    student.student.id,
  );

  await synchronize(f.event.id);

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

  await synchronize(f.event.id);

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

it('deduplicates organizers across clubs and revokes participation only after losing every qualifying role', async () => {
  const f = await submittedFixture();

  await publishEvent(f);

  const collaborator =
    await createClub();

  /*
   * Synthetic accepted collaboration fixture.
   * The full published-event revision workflow
   * will be implemented in milestone 9F.
   */
  await prisma.eventClub.create({
  data: {
    eventId: f.event.id,

    clubId: collaborator.id,

    invitedByAccountId: f.admin.account.id,

    status: 'ACCEPTED',

    acceptedRevision: 1,
  },
});

  const student = await createStudent();

  const first =
    await grantBoardQualification(
      f.club.id,

      student.student.id,
    );

  const second =
    await grantBoardQualification(
      collaborator.id,

      student.student.id,
    );

  await synchronize(f.event.id);

  const original =
    await getRegistration(
      f.event.id,

      student.account.id,
    );

  expect(original).toMatchObject({
    generation: 1,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    organizerClubIds: [
      f.club.id,

      collaborator.id,
    ].sort(),
  });

  expect(
    await prisma.eventRegistration.count({
      where: {
        eventId: f.event.id,

        accountId: student.account.id,
      },
    }),
  ).toBe(1);

  await prisma.boardAppointment.update({
    where: {
      id: first.appointment.id,
    },

    data: {
      endedAt: new Date(),
    },
  });

  await synchronize(f.event.id);

  const remaining =
    await getRegistration(
      f.event.id,

      student.account.id,
    );

  expect(remaining).toMatchObject({
    id: original.id,

    generation: 1,

    status: 'CONFIRMED',

    participationType: 'ORGANIZER',

    organizerClubIds: [
      collaborator.id,
    ],
  });

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: original.id,

        kind: 'REVOKED',
      },
    }),
  ).toBe(0);

  await prisma.boardAppointment.update({
    where: {
      id: second.appointment.id,
    },

    data: {
      endedAt: new Date(),
    },
  });

  await synchronize(f.event.id);

  const revoked =
    await getRegistration(
      f.event.id,

      student.account.id,
    );

  expect(revoked).toMatchObject({
    id: original.id,

    generation: 1,

    participationType: 'ORGANIZER',

    status: 'CANCELLED',

    endReason: 'ORGANIZER_REVOKED',
  });

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: original.id,

        kind: 'REVOKED',
      },
    }),
  ).toBe(1);
});


it('automatically synchronizes organizer participation after direct board appointment creation', async () => {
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

  const registration =
    await getRegistration(
      f.event.id,

      candidate.account.id,
    );

  expect(registration).toMatchObject({
    generation: 1,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',

    organizerClubIds: [
      f.club.id,
    ],
  });

  expect(
    registration.amountDue.toFixed(2),
  ).toBe('0.00');

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: registration.id,
      },
    }),
  ).toBe(2);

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


it('automatically registers an organizer when a future board appointment becomes effective through rescheduling', async () => {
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

  const registration =
    await getRegistration(
      f.event.id,

      candidate.account.id,
    );

  expect(registration).toMatchObject({
    generation: 1,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',
  });

  expect(
    registration.amountDue.toFixed(2),
  ).toBe('0.00');
});


it('automatically revokes organizer participation after board appointment termination', async () => {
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
          boardDateAfter(0),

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

  const before =
    await getRegistration(
      f.event.id,

      candidate.account.id,
    );

  expect(before).toMatchObject({
    participationType: 'ORGANIZER',

    status: 'CONFIRMED',
  });

  const ended =
    await boardService.end(
      created.appointment.id,

      boardDateAfter(0),

      f.admin.deanship.id,
    );

  expect(ended.endedAt)
    .not.toBeNull();

  const after =
    await getRegistration(
      f.event.id,

      candidate.account.id,
    );

  expect(after).toMatchObject({
    id: before.id,

    generation: before.generation,

    participationType: 'ORGANIZER',

    status: 'CANCELLED',

    endReason: 'ORGANIZER_REVOKED',
  });

  expect(after.cancelledAt)
    .not.toBeNull();

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,

        kind: 'REVOKED',
      },
    }),
  ).toBe(1);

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
        eventRegistrationId:
          before.id,
      },
    }),
  ).toBe(0);
});


it('scheduled reconciliation creates organizer participation when a board appointment becomes effective', async () => {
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

  const reconciler =
    createOrganizerReconciler();

await reconciler.reconcileEvent(f.event.id);

  const registration =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  expect(registration).toMatchObject({
    generation: 1,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',

    organizerClubIds: [
      f.club.id,
    ],
  });

  expect(
    registration.amountDue.toFixed(2),
  ).toBe('0.00');

await reconciler.reconcileEvent(f.event.id);
  expect(
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    ),
  ).toEqual(registration);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: registration.id,
      },
    }),
  ).toBe(2);
});

it('scheduled reconciliation revokes organizer participation when membership coverage expires', async () => {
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

  expect(before.status)
    .toBe('CONFIRMED');

  const expiredMembership =
    await prisma.membership.update({
      where: {
        id: boardMember.membership.id,
      },

      data: {
        expiresAt:
          new Date(Date.now() - 1000),
      },
    });

  const reconciler =
    createOrganizerReconciler();

await reconciler.reconcileEvent(f.event.id);

  const after =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  expect(after).toMatchObject({
    id: before.id,

    generation: before.generation,

    participationType: 'ORGANIZER',

    status: 'CANCELLED',

    endReason: 'ORGANIZER_REVOKED',
  });

  expect(after.cancelledAt)
    .not.toBeNull();

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,

        kind: 'REVOKED',
      },
    }),
  ).toBe(1);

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

it('scheduled reconciliation does not modify historical organizer participation', async () => {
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

  const reconciler =
    createOrganizerReconciler();

await reconciler.reconcileEvent(f.event.id);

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

it('revokes organizer participation when the student account becomes disabled', async () => {
  const f = await submittedFixture();

  const boardMember =
    await addBoardMember(f.club.id);

  await publishEvent(f);

  const before =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  expect(before.status)
    .toBe('CONFIRMED');

  await prisma.account.update({
    where: {
      id: boardMember.account.id,
    },

    data: {
      status: 'DISABLED',
    },
  });

  await createOrganizerReconciler()
    .reconcileEvent(f.event.id);

  const after =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  expect(after).toMatchObject({
    id: before.id,

    generation: before.generation,

    participationType: 'ORGANIZER',

    status: 'CANCELLED',

    endReason: 'ORGANIZER_REVOKED',
  });

  expect(
    await prisma.membership.findUniqueOrThrow({
      where: {
        id: boardMember.membership.id,
      },
    }),
  ).toEqual(boardMember.membership);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: before.id,

        kind: 'REVOKED',
      },
    }),
  ).toBe(1);
});

it('reconciles newly effective organizer participation during eligibility retrieval', async () => {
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

  const eligibility =
    new EventEligibilityService(
      prisma,

      createOrganizerParticipationService(),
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

  const registration =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  expect(registration).toMatchObject({
    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    generation: 1,
  });
});

it('reconciles lost organizer qualification during eligibility retrieval', async () => {
  const f = await submittedFixture();

  const boardMember =
    await addBoardMember(f.club.id);

  await publishEvent(f);

  const before =
    await getRegistration(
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

  const eligibility =
    new EventEligibilityService(
      prisma,

      createOrganizerParticipationService(),
    );

  const quote =
    await eligibility.getStudentEligibility(
      f.event.id,

      boardMember.account.id,
    );

  expect(quote).toMatchObject({
    eligible: true,

    isOrganizer: false,

    tier: 'MEMBER',

    amount: '10.00',

    canRegister: true,
  });

  const after =
    await getRegistration(
      f.event.id,

      boardMember.account.id,
    );

  expect(after).toMatchObject({
    id: before.id,

    generation: before.generation,

    status: 'CANCELLED',

    endReason: 'ORGANIZER_REVOKED',
  });

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: before.id,
      },
    }),
  ).toBe(0);
});




it('successfully executes a bounded organizer reconciliation batch against PostgreSQL', async () => {
  const lifecycle =
    new EventRegistrationLifecycleService();

  const organizerParticipation =
    new EventOrganizerParticipationService(
      lifecycle,
    );

  const reconciler =
    new EventOrganizerReconcilerService(
      prisma,

      organizerParticipation,
    );

  const reconcileEvent =
    jest.spyOn(
      reconciler,

      'reconcileEvent',
    );

  try {
    await reconciler.reconcile();

    expect(
      reconcileEvent.mock.calls.length,
    ).toBeLessThanOrEqual(25);

    expect(
      reconcileEvent.mock.calls.length,
    ).toBeGreaterThan(0);

    const firstBatchIds =
      reconcileEvent.mock.calls.map(
        call => call[0],
      );

    expect(
      new Set(firstBatchIds).size,
    ).toBe(firstBatchIds.length);

    await Promise.all(
      reconcileEvent.mock.results.map(
        result => result.value,
      ),
    );

    await reconciler.reconcile();

    await Promise.all(
      reconcileEvent.mock.results.map(
        result => result.value,
      ),
    );

    expect(
      reconcileEvent.mock.calls.length,
    ).toBeLessThanOrEqual(50);
  } finally {
    reconcileEvent.mockRestore();

    await reconciler.onModuleDestroy();
  }
});


});


describe('Sprint 9C - Student registration', () => {
  function registrationService() {
    const lifecycle =
      new EventRegistrationLifecycleService();

    const organizer =
      new EventOrganizerParticipationService(
        lifecycle,
      );

    const eligibility =
      new EventEligibilityService(
        prisma,
        organizer,
      );

    return new EventRegistrationsService(
      prisma,

      eligibility,

      organizer,

      lifecycle,
    );
  }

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
    organizer,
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
      createOrganizerParticipationService(),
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
    createOrganizerParticipationService(),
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

    createOrganizerParticipationService(),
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

  await addActiveMembership(
    f.club.id,
    cashAttendee.student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,

      studentId:
        cashAttendee.student.student.id,

      position: 'Board Member',

      startDate:
        new Date(Date.now() - DAY_MS),

      endDate:
        new Date(Date.now() + 180 * DAY_MS),
    },
  });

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

  await addActiveMembership(
    f.club.id,
    student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,

      studentId: student.student.id,

      position: 'Board Member',

      startDate:
        new Date(Date.now() - DAY_MS),

      endDate:
        new Date(
          Date.now() + 180 * DAY_MS,
        ),
    },
  });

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

  await addActiveMembership(
    f.club.id,
    attendee.student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,
      studentId: attendee.student.student.id,
      position: 'BOARD_MEMBER',

      startDate:
        new Date(Date.now() - DAY_MS),
    },
  });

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

  await addActiveMembership(
    f.club.id,
    attendee.student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,
      studentId: attendee.student.student.id,
      position: 'BOARD_MEMBER',

      startDate:
        new Date(Date.now() - DAY_MS),
    },
  });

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

  await addActiveMembership(
    f.club.id,
    first.student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,

      studentId:
        first.student.student.id,

      position: 'Board Member',

      startDate:
        new Date(Date.now() - DAY_MS),

      endDate:
        new Date(Date.now() + 180 * DAY_MS),
    },
  });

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

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: f.event.id,
      },
    });

  await prisma.eventClub.create({
    data: {
      eventId: f.event.id,

      clubId: collaborator.club.id,

      status: 'ACCEPTED',

      acceptedRevision: event.revision,

      invitedByAccountId: f.admin.account.id,
    },
  });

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



it('persists newly qualified organizer participation even when ordinary registration is rejected', async () => {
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

  await expect(
    registrationService().register(
      f.event.id,

      student.account.id,
    ),
  ).rejects.toMatchObject({
    response: expect.objectContaining({
      code: 'ORGANIZER_PARTICIPATION',
    }),
  });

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
    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',
  });

  expect(
    registration.amountDue.toFixed(2),
  ).toBe('0.00');
});


it('discovers newly qualified organizer participation when retrieving the student registration list', async () => {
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

      startDate: getLocalBoardDate(
        new Date(),
      ),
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

  expect(registrations).toHaveLength(1);

  expect(registrations[0]).toMatchObject({
    eventId: f.event.id,

    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    amountDue: '0.00',

    canPay: false,

    canCancel: false,

    canRequestWithdrawal: false,
  });
});


it('reconciles lost organizer qualification before filtering the student registration list', async () => {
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

  const confirmed =
    await service.findMyRegistrations(
      f.admin.account.id,

      {
        participationType: 'ORGANIZER',

        status: 'CONFIRMED',
      },
    );

  expect(
    confirmed.some(
      row => row.eventId === f.event.id,
    ),
  ).toBe(false);

  const cancelled =
    await service.findMyRegistrations(
      f.admin.account.id,

      {
        participationType: 'ORGANIZER',

        status: 'CANCELLED',
      },
    );

  expect(
    cancelled.find(
      row => row.eventId === f.event.id,
    ),
  ).toMatchObject({
    participationType: 'ORGANIZER',

    status: 'CANCELLED',

    endReason: 'ORGANIZER_REVOKED',
  });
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

  await addActiveMembership(
    f.club.id,

    student.student.id,
  );

  await prisma.boardAppointment.create({
    data: {
      clubId: f.club.id,

      studentId: student.student.id,

      position: 'Board Member',

      startDate:
        getLocalBoardDate(new Date()),
    },
  });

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
  createOrganizerParticipationService(),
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
  createOrganizerParticipationService(),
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
        createOrganizerParticipationService(),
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