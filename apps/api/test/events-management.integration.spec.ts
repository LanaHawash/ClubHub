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

import {
  EventApprovalService,
} from '../src/modules/events/event-approval.service';

import {
  EventApprovalReadService,
} from '../src/modules/events/event-approval-read.service';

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
      new EventApprovalService(prisma),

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
        new EventApprovalService(prisma),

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
    const f =
      await publishedFixture();

    const result =
      await publicService.findOne(
        f.event.id,
      );

    expect(result)
      .toMatchObject({
        id: f.event.id,

        status: 'PUBLISHED',

        period: 'upcoming',

        registrationState: 'OPEN',

        memberFee: '10.00',

        nonMemberFee: '20.00',

        seatsLeft: null,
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
  function eligibilityService() {
    return new EventEligibilityService(
      prisma,
    );
  }

  it('returns the personalized member price and open registration state', async () => {
    const f =
      await publishedFixture();

    const quote =
      await eligibilityService()
        .getStudentEligibility(
          f.event.id,

          f.admin.account.id,
        );

    expect(quote)
      .toMatchObject({
        eventId: f.event.id,

        eligible: true,

        isMember: true,

        tier: 'MEMBER',

        amount: '10.00',

        currency: 'ILS',

        registrationState: 'OPEN',

        canRegister: false,
      });
  });

  it('returns closed registration without changing academic or membership eligibility', async () => {
    const f =
      await publishedFixture();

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

          f.admin.account.id,
        );

    expect(quote)
      .toMatchObject({
        eligible: true,

        isMember: true,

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

        'tier',

        'amount',

        'currency',

        'registrationState',

        'canRegister',
      ].sort(),
    );
  });

  it('does not create registrations or modify the event when calculating eligibility', async () => {
    const f =
      await publishedFixture();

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

    expect(
      await prisma.eventRegistration.count({
        where: {
          eventId: f.event.id,
        },
      }),
    ).toBe(0);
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
    );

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