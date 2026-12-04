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
import {
  EventEligibilityService,
} from '../src/modules/events/event-eligibility.service';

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
    );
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

      canRegister: false,
    });
  });

  it('returns the member fee for an active organizer club member', async () => {
    const f = await publishedFixture();

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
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

          f.admin.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      isMember: true,

      amount: '10.00',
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

    const result =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          collaboratorAdmin.account.id,
        );

    expect(result).toMatchObject({
      eligible: true,

      isMember: true,

      tier: 'MEMBER',

      amount: '10.00',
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

      canRegister: false,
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

  it('does not create registrations when calculating student eligibility', async () => {
    const f = await publishedFixture();

    await eligibilityService()
      .getStudentEligibility(
        f.event.id,

        f.admin.account.id,
      );

    expect(
      await prisma.eventRegistration.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(0);
  });
});
});