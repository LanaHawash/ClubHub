import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  EventStatus,
  Prisma,
} from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';

import { ClubAdminAssignmentsService } from '../clubs/club-admin-assignments.service';

import { CreateEventDto } from './dto/create-event.dto';

import { normalizeEventContent } from './event-content';

import {
  EventManagementQueryDto,
} from './dto/event-management-query.dto';

import { SaveEventDto } from './dto/save-event.dto';

import {
  getEventSubmissionErrors,
} from './event-submission-validation';

const managementEventInclude = {
  club: {
    select: {
      id: true,
      name: true,
      logoUrl: true,
      classification: true,
    },
  },

  eligibleFaculties: {
    include: {
      faculty: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  eligibleMajors: {
    include: {
      major: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  collaborators: {
    include: {
      club: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
        },
      },
    },
  },

  _count: {
    select: {
      approvals: true,
      registrations: true,
    },
  },
} satisfies Prisma.EventInclude;

type ManagementEventRecord =
  Prisma.EventGetPayload<{
    include: typeof managementEventInclude;
  }>;

@Injectable()
export class EventManagementService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  private formatManagementEvent(
  event: ManagementEventRecord,
) {
  const {
    _count,
    eligibleFaculties,
    eligibleMajors,
    collaborators,
    ...content
  } = event;

const isEditable =
  !event.legacyHistorical &&

  (
    event.status === EventStatus.DRAFT ||

    event.status === EventStatus.REJECTED
  );

  const canDelete =
    event.status === EventStatus.DRAFT &&
    event.approvalRound === 0 &&
event.submittedAt === null &&
event.publishedAt === null &&
_count.approvals === 0 &&
    _count.registrations === 0 &&
    !event.legacyHistorical;

    const submissionErrors =
  getEventSubmissionErrors({
    ...event,

    eligibleFacultyIds:
      eligibleFaculties.map(
        (item) => item.facultyId,
      ),

    eligibleMajorIds:
      eligibleMajors.map(
        (item) => item.majorId,
      ),
  });

  return {
    ...content,

    memberFee: event.memberFee.toFixed(2),

    nonMemberFee: event.nonMemberFee.toFixed(2),

    eligibleFacultyIds:
      eligibleFaculties.map(
        (item) => item.facultyId,
      ),

    eligibleMajorIds:
      eligibleMajors.map(
        (item) => item.majorId,
      ),

    eligibleFaculties:
      eligibleFaculties.map(
        (item) => item.faculty,
      ),

    eligibleMajors:
      eligibleMajors.map(
        (item) => item.major,
      ),

    collaborators: collaborators.map(
      (item) => ({
        clubId: item.clubId,
        club: item.club,
        status: item.status,
        acceptedRevision: item.acceptedRevision,
      }),
    ),
submissionErrors,
    permissions: {
      canEdit: isEditable,

      canDelete,

      canSubmit: false,

      canRespond: false,

      canUpdateMeetingLink: false,

      canApprove: false,

      canReject: false,
    },
  };
}

  private async validateAcademicReferences(
    db: Prisma.TransactionClient,

    facultyIds: string[],

    majorIds: string[],
  ) {
    const facultyCount = await db.faculty.count({
      where: {
        id: {
          in: facultyIds,
        },
      },
    });

    if (facultyCount !== facultyIds.length) {
      throw new BadRequestException(
        'One or more selected faculties are invalid.',
      );
    }

    const majorCount = await db.major.count({
      where: {
        id: {
          in: majorIds,
        },
      },
    });

    if (majorCount !== majorIds.length) {
      throw new BadRequestException(
        'One or more selected majors are invalid.',
      );
    }
  }

  private async lockManagedEvent(
  tx: Prisma.TransactionClient,

  eventId: string,

  accountId: string,
) {
  const locked = await tx.$queryRaw<
    { id: string }[]
  >`
    SELECT "id"
    FROM "Event"
    WHERE "id" = ${eventId}::uuid
    FOR UPDATE
  `;

  if (locked.length === 0) {
    throw new NotFoundException(
      'Event not found.',
    );
  }

  const event = await tx.event.findUnique({
    where: {
      id: eventId,
    },

    include: managementEventInclude,
  });

  if (!event) {
    throw new NotFoundException(
      'Event not found.',
    );
  }

  await this.clubAdminAssignments.assertCanManageClub(
    event.clubId,
    accountId,
    tx,
  );

  return event;
}
private assertExpectedRevision(
  event: ManagementEventRecord,

  expectedRevision: number,
) {
  if (event.revision !== expectedRevision) {
    throw new ConflictException({
      code: 'STALE_EVENT_REVISION',

      message:
        'This event has changed. Refresh it before continuing.',

      currentRevision: event.revision,
    });
  }
}

private hasContentChanged(
  event: ManagementEventRecord,

  content: ReturnType<typeof normalizeEventContent>,

  facultyIds: string[],

  majorIds: string[],
): boolean {
  const sameValue = (
    previous: unknown,

    next: unknown,
  ): boolean => {
    if (
      previous instanceof Date &&
      next instanceof Date
    ) {
      return (
        previous.getTime() === next.getTime()
      );
    }

    if (
      Prisma.Decimal.isDecimal(previous) &&
      Prisma.Decimal.isDecimal(next)
    ) {
      return previous.equals(next);
    }

    return previous === next;
  };

  const contentChanged = (
    Object.keys(content) as Array<
      keyof typeof content
    >
  ).some((key) =>
    !sameValue(
      event[key],

      content[key],
    ),
  );

  const sameIds = (
    previous: string[],

    next: string[],
  ) => {
    const a = [...previous].sort();
    const b = [...next].sort();

    return (
      a.length === b.length &&

      a.every(
        (id, index) => id === b[index],
      )
    );
  };

  const facultiesChanged = !sameIds(
    event.eligibleFaculties.map(
      (item) => item.facultyId,
    ),

    facultyIds,
  );

  const majorsChanged = !sameIds(
    event.eligibleMajors.map(
      (item) => item.majorId,
    ),

    majorIds,
  );

  return (
    contentChanged ||

    facultiesChanged ||

    majorsChanged
  );
}

  async createDraft(
    accountId: string,

    dto: CreateEventDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.clubAdminAssignments.assertCanManageClub(
        dto.organizerClubId,
        accountId,
        tx,
      );

      const content = normalizeEventContent(dto);

      await this.validateAcademicReferences(
        tx,
        dto.eligibleFacultyIds,
        dto.eligibleMajorIds,
      );

      const event = await tx.event.create({
        data: {
          ...content,

          clubId: dto.organizerClubId,

          createdByAccountId: accountId,

          status: EventStatus.DRAFT,

          currency: 'ILS',

          revision: 1,

          approvalRound: 0,

          legacyHistorical: false,

          eligibleFaculties: {
            create: dto.eligibleFacultyIds.map(
              (facultyId) => ({
                facultyId,
              }),
            ),
          },

          eligibleMajors: {
            create: dto.eligibleMajorIds.map(
              (majorId) => ({
                majorId,
              }),
            ),
          },
        },

        include: managementEventInclude,
      });

      return this.formatManagementEvent(event);
    });
  }
  async findManagedEvents(
  clubId: string,

  accountId: string,

  query: EventManagementQueryDto,
) {
  return this.prisma.$transaction(async (tx) => {
    await this.clubAdminAssignments.assertCanManageClub(
      clubId,
      accountId,
      tx,
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.EventWhereInput = {
      clubId,

      ...(query.status
        ? {
            status: query.status,
          }
        : {}),
    };

    const total = await tx.event.count({
      where,
    });

    const events = await tx.event.findMany({
      where,

      include: managementEventInclude,

      orderBy: [
        {
          updatedAt: 'desc',
        },
        {
          id: 'asc',
        },
      ],

      skip: (page - 1) * limit,

      take: limit,
    });

    return {
      items: events.map(
        (event) =>
          this.formatManagementEvent(event),
      ),

      total,
      page,
      limit,
    };
  });
}
async findManagedEvent(
  eventId: string,

  accountId: string,
) {
  return this.prisma.$transaction(async (tx) => {
    const ownership = await tx.event.findUnique({
      where: {
        id: eventId,
      },

      select: {
        clubId: true,
      },
    });

    if (!ownership) {
      throw new NotFoundException(
        'Event not found.',
      );
    }

    await this.clubAdminAssignments.assertCanManageClub(
      ownership.clubId,
      accountId,
      tx,
    );

    const event = await tx.event.findUnique({
      where: {
        id: eventId,
      },

      include: managementEventInclude,
    });

    if (!event) {
      throw new NotFoundException(
        'Event not found.',
      );
    }

    return this.formatManagementEvent(event);
  });
}

async saveEvent(
  eventId: string,

  accountId: string,

  dto: SaveEventDto,
) {
  return this.prisma.$transaction(async (tx) => {
    const event = await this.lockManagedEvent(
      tx,
      eventId,
      accountId,
    );

    this.assertExpectedRevision(
      event,
      dto.expectedRevision,
    );

    if (
      event.legacyHistorical ||

      (
        event.status !== EventStatus.DRAFT &&

        event.status !== EventStatus.REJECTED
      )
    ) {
      throw new ConflictException({
        code: 'EVENT_NOT_EDITABLE',

        message:
          'This event cannot currently be edited.',
      });
    }

    const content =
      normalizeEventContent(dto);

    await this.validateAcademicReferences(
      tx,
      dto.eligibleFacultyIds,
      dto.eligibleMajorIds,
    );

    const changed = this.hasContentChanged(
      event,

      content,

      dto.eligibleFacultyIds,

      dto.eligibleMajorIds,
    );

    if (!changed) {
      return this.formatManagementEvent(
        event,
      );
    }

    const updated = await tx.event.update({
      where: {
        id: eventId,
      },

      data: {
        ...content,

        revision: {
          increment: 1,
        },

        status: EventStatus.DRAFT,

        submittedAt: null,

        eligibleFaculties: {
          deleteMany: {},

          create:
            dto.eligibleFacultyIds.map(
              (facultyId) => ({
                facultyId,
              }),
            ),
        },

        eligibleMajors: {
          deleteMany: {},

          create:
            dto.eligibleMajorIds.map(
              (majorId) => ({
                majorId,
              }),
            ),
        },
      },

      include: managementEventInclude,
    });

    return this.formatManagementEvent(
      updated,
    );
  });
}
async deleteDraft(
  eventId: string,

  accountId: string,

  expectedRevision: number,
): Promise<void> {
  await this.prisma.$transaction(async (tx) => {
    const event = await this.lockManagedEvent(
      tx,
      eventId,
      accountId,
    );

    this.assertExpectedRevision(
      event,
      expectedRevision,
    );

    const canDelete =
      event.status === EventStatus.DRAFT &&

      event.approvalRound === 0 &&

      event.submittedAt === null &&

      event.publishedAt === null &&

      event._count.approvals === 0 &&

      event._count.registrations === 0 &&

      !event.legacyHistorical;

    if (!canDelete) {
      throw new ConflictException({
        code: 'EVENT_NOT_DELETABLE',

        message:
          'Only never-submitted drafts without registration or approval history can be deleted.',
      });
    }

    await tx.eventEligibleFaculty.deleteMany({
      where: {
        eventId,
      },
    });

    await tx.eventEligibleMajor.deleteMany({
      where: {
        eventId,
      },
    });

    await tx.eventClub.deleteMany({
      where: {
        eventId,
      },
    });

    await tx.event.delete({
      where: {
        id: eventId,
      },
    });
  });
}
}