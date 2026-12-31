import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountRole, AccountStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AssignClubAdminDto } from './dto/assign-club-admin.dto';
import type { Prisma } from '../../generated/prisma/client';
import {
  getLocalBoardDate,
} from '../../shared/membership/board-term';
import {
  notifyBoardTransition,
} from '../../shared/notifications/board-notifications';
@Injectable()
export class ClubAdminAssignmentsService {
  constructor(private readonly prisma: PrismaService) {}

private boardIsCurrent(
  startDate: Date,

  endDate: Date | null,

  endedAt: Date | null,
): boolean {
  const today =
    getLocalBoardDate(
      new Date(),
    );

  return (
    !endedAt &&

    startDate <= today &&

    (
      !endDate ||
      endDate >= today
    )
  );
}

  private currentBoardWhere() {
  const today =
    getLocalBoardDate(
      new Date(),
    );

  return {
    endedAt: null,

    startDate: {
      lte: today,
    },

    OR: [
      {
        endDate: null,
      },

      {
        endDate: {
          gte: today,
        },
      },
    ],
  };
}
private activeMembershipWhere(
  now: Date = new Date(),
) {
  return {
    activatedAt: {
      lte: now,
    },

    expiresAt: {
      gt: now,
    },
  };
}
  private async assertActiveDeanship(accountId: string) {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId }, select: { role: true, status: true },
    });
    if (!account || account.role !== AccountRole.DEANSHIP || account.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException('Only an active Deanship account can manage administrators.');
    }
  }

  private async assertActiveStudent(
  accountId: string,
  db: Prisma.TransactionClient = this.prisma,
) {
  const account = await db.account.findUnique({
    where: {
      id: accountId,
    },

    select: {
      id: true,
      role: true,
      status: true,
      universityStudentId: true,
    },
  });

  if (
    !account ||
    account.role !== AccountRole.STUDENT ||
    account.status !== AccountStatus.ACTIVE ||
    !account.universityStudentId
  ) {
    throw new ForbiddenException(
      'Only active registered students can access club administration.',
    );
  }
}

  async assignAdmin(clubId: string, dto: AssignClubAdminDto, assignedById: string) {
    await this.assertActiveDeanship(assignedById);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Club" WHERE id = ${clubId}::uuid FOR UPDATE`;
const club = await tx.club.findUnique({
  where: { id: clubId },
  select: {
    status: true,
    name: true,
  },
});
      if (!club) throw new NotFoundException('Club not found.');
      if (club.status !== 'ACTIVE') throw new BadRequestException('Archived clubs cannot receive administrators.');

      const appointment = await tx.boardAppointment.findUnique({
        where: { id: dto.boardAppointmentId },
        select: {
          id: true, clubId: true, startDate: true, endDate: true, endedAt: true,
          student: { select: { account: { select: { id: true, role: true, status: true } } } },
        },
      });
      const account = appointment?.student.account;
      if (!appointment || appointment.clubId !== clubId ||
          !this.boardIsCurrent(appointment.startDate, appointment.endDate, appointment.endedAt) ||
          !account || account.role !== AccountRole.STUDENT || account.status !== AccountStatus.ACTIVE) {
        throw new BadRequestException('Select a current board member with an active ClubHub student account.');
      }
      /*
 * Serialize administrator assignment for the
 * same account, including requests from
 * different clubs.
 */
await tx.$queryRaw<{ id: string }[]>`
  SELECT "id"
  FROM "Account"
  WHERE "id" = ${account.id}::uuid
  FOR UPDATE
`;

const currentAccount =
  await tx.account.findUniqueOrThrow({
    where: {
      id: account.id,
    },

    select: {
      role: true,

      status: true,
    },
  });

if (
  currentAccount.role !== AccountRole.STUDENT ||
  currentAccount.status !== AccountStatus.ACTIVE
) {
  throw new BadRequestException(
    'The selected board member no longer has an active student account.',
  );
}
const now = new Date();

const activeMembership =
  await tx.membership.findFirst({
    where: {
      clubId,

      student: {
        account: {
          is: {
            id: account.id,
          },
        },
      },

      ...this.activeMembershipWhere(now),
    },

    select: {
      id: true,
    },
  });

if (!activeMembership) {
  throw new BadRequestException(
    'The selected board member must have an active membership in this club.',
  );
}
      // Count only effective administrators. Expired terms no longer reserve a position.
     const assignments =
  await tx.clubAdminAssignment.findMany({
    where: {
      revokedAt: null,

      club: {
        status: 'ACTIVE',
      },

      account: {
        role: AccountRole.STUDENT,
        status: AccountStatus.ACTIVE,
      },

      boardAppointment: {
        is: this.currentBoardWhere(),
      },
    },

    select: {
      clubId: true,
      accountId: true,
      position: true,

      boardAppointment: {
        select: {
          student: {
            select: {
              memberships: {
                where: this.activeMembershipWhere(now),

                select: {
                  clubId: true,
                },
              },
            },
          },
        },
      },
    },
  });

const active = assignments.filter(
  assignment =>
    assignment.boardAppointment?.student.memberships.some(
      membership =>
        membership.clubId === assignment.clubId,
    ) === true,
);
      if (active.some((item) => item.clubId === clubId && item.position === dto.position)) {
        throw new ConflictException('This club already has an administrator in that position.');
      }
      if (active.some((item) => item.accountId === account.id)) {
        throw new ConflictException('This student already has active club administrator access.');
      }
      if (active.filter((item) => item.clubId === clubId).length >= 2) {
        throw new ConflictException('Only two active administrators are allowed per club.');
      }
     const assignment = await tx.clubAdminAssignment.create({
  data: {
    clubId,
    accountId: account.id,
    boardAppointmentId: appointment.id,
    position: dto.position,
    assignedById,
  },
  select: {
    id: true,
    clubId: true,
    accountId: true,
    boardAppointmentId: true,
    position: true,
    assignedAt: true,
    revokedAt: true,
  },
});

await notifyBoardTransition(tx, {
  recipientAccountId: account.id,
  kind: 'CLUB_ADMIN_ACCESS_GRANTED',
  sourceId: assignment.id,
  title: 'Club administrator access granted',
  body: `You have been granted administrator access to ${club.name}. You can now manage the club through Manage Club.`,
  targetReference: `club:${clubId}`,
  occurredAt: assignment.assignedAt,
});

return assignment;
    });
  }

 async revokeAdmin(
  clubId: string,
  assignmentId: string,
  revokedById: string,
) {
  await this.assertActiveDeanship(revokedById);

  return this.prisma.$transaction(async tx => {
    await tx.$queryRaw`
      SELECT id
      FROM "Club"
      WHERE id = ${clubId}::uuid
      FOR UPDATE
    `;

    const assignment =
      await tx.clubAdminAssignment.findFirst({
        where: {
          id: assignmentId,
          clubId,
          revokedAt: null,
        },
        select: {
          id: true,
          clubId: true,
          accountId: true,
          position: true,
        },
      });

    if (!assignment) {
      throw new NotFoundException(
        'Active administrator assignment not found.',
      );
    }

    const now = new Date();

    const revoked =
      await tx.clubAdminAssignment.updateMany({
        where: {
          id: assignmentId,
          clubId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokedById,
        },
      });

    if (revoked.count !== 1) {
      throw new ConflictException(
        'This administrator assignment has already been revoked.',
      );
    }

    const club = await tx.club.findUniqueOrThrow({
      where: {
        id: clubId,
      },
      select: {
        name: true,
      },
    });

    await notifyBoardTransition(tx, {
      recipientAccountId: assignment.accountId,
      kind: 'CLUB_ADMIN_ACCESS_REMOVED',
      sourceId: assignment.id,
      title: 'Club administrator access removed',
      body: `Your administrator access to ${club.name} has been removed.`,
      targetReference: `club:${clubId}`,
      occurredAt: now,
    });

    return {
      message: 'Administrator access revoked successfully.',
      assignmentId,
      clubId,
      accountId: assignment.accountId,
      position: assignment.position,
    };
  });
}

async getMyAdminAssignments(accountId: string) {
  await this.assertActiveStudent(accountId);

  const now = new Date();

  const assignments =
    await this.prisma.clubAdminAssignment.findMany({
      where: {
        accountId,
        revokedAt: null,

        club: {
          status: 'ACTIVE',
        },

        boardAppointment: {
          is: this.currentBoardWhere(),
        },
      },

      select: {
        id: true,
        clubId: true,
        position: true,
        assignedAt: true,

        club: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            classification: true,
          },
        },

        boardAppointment: {
          select: {
            student: {
              select: {
                memberships: {
                  where: this.activeMembershipWhere(now),

                  select: {
                    clubId: true,
                  },
                },
              },
            },
          },
        },
      },

      orderBy: {
        assignedAt: 'asc',
      },
    });

  return assignments
    .filter(
      assignment =>
        assignment.boardAppointment?.student.memberships.some(
          membership =>
            membership.clubId === assignment.clubId,
        ),
    )
    .map(({ boardAppointment, ...assignment }) => assignment);
}

async assertCanManageClub(
  clubId: string,
  accountId: string,
  db: Prisma.TransactionClient = this.prisma,
) {
  await this.assertActiveStudent(
    accountId,
    db,
  );

  const now = new Date();

  const assignment =
    await db.clubAdminAssignment.findFirst({
      where: {
        clubId,
        accountId,
        revokedAt: null,

        club: {
          status: 'ACTIVE',
        },

        boardAppointment: {
          is: {
            ...this.currentBoardWhere(),

            student: {
              memberships: {
                some: {
                  clubId,

                  ...this.activeMembershipWhere(now),
                },
              },
            },
          },
        },
      },

      select: {
        id: true,
        position: true,
      },
    });

  if (!assignment) {
    throw new ForbiddenException(
      'You do not have administrative access to this club.',
    );
  }

  return assignment;
}

  async getClubAdminOverview(clubId: string, accountId: string) {
    const assignment = await this.assertCanManageClub(clubId, accountId);
    const club = await this.prisma.club.findUnique({
      where: { id: clubId },
      select: {
        id: true, name: true, description: true, logoUrl: true, classification: true,
        status: true, foundedYear: true, contactEmail: true, meetingInfo: true,
        createdAt: true, updatedAt: true,
        supervisor: { select: { id: true } },
      },
    });
    if (!club) throw new NotFoundException('Club not found.');
    return { club, administrator: { assignmentId: assignment.id, position: assignment.position } };
  }

  async getClubAdminAssignments(clubId: string) {
    const club = await this.prisma.club.findUnique({ where: { id: clubId }, select: { id: true } });
    if (!club) throw new NotFoundException('Club not found.');
    return this.prisma.clubAdminAssignment.findMany({
      where: {
        clubId, revokedAt: null,
        boardAppointment: { is: this.currentBoardWhere() },
      },
      select: {
        id: true, clubId: true, accountId: true, boardAppointmentId: true,
        position: true, assignedAt: true,
        account: {
          select: {
            id: true, email: true,
            universityStudent: { select: { fullName: true, universityId: true } },
          },
        },
      },
      orderBy: { assignedAt: 'asc' },
    });
  }
}
