import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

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
});