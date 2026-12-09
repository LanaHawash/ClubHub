import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  getLocalBoardDate,
} from '../membership/board-term';

/**
 * Resolve effective administrators at the time
 * of the committed business transition.
 */
export async function getEventClubAdminRecipients(
  tx: Prisma.TransactionClient,

  clubIds: readonly string[],

  now: Date,
): Promise<string[]> {
  const uniqueClubIds = [
    ...new Set(clubIds),
  ];

  if (uniqueClubIds.length === 0) {
    return [];
  }

  const today =
    getLocalBoardDate(now);

  const assignments =
    await tx.clubAdminAssignment.findMany({
      where: {
        clubId: {
          in: uniqueClubIds,
        },

        revokedAt: null,

        club: {
          status: 'ACTIVE',
        },

        account: {
          role: 'STUDENT',

          status: 'ACTIVE',

          universityStudentId: {
            not: null,
          },
        },

        boardAppointment: {
          is: {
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
          },
        },
      },

      select: {
        accountId: true,

        clubId: true,

        account: {
          select: {
            universityStudentId: true,
          },
        },

        boardAppointment: {
          select: {
            clubId: true,

            studentId: true,

            student: {
              select: {
                memberships: {
                  where: {
                    clubId: {
                      in: uniqueClubIds,
                    },

                    activatedAt: {
                      lte: now,
                    },

                    expiresAt: {
                      gt: now,
                    },
                  },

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

  const accountIds =
    assignments
      .filter(assignment => {
        const appointment =
          assignment.boardAppointment;

        return (
          appointment !== null &&

          appointment.clubId ===
            assignment.clubId &&

          appointment.studentId ===
            assignment.account.universityStudentId &&

          appointment.student.memberships.some(
            membership =>
              membership.clubId ===
                assignment.clubId,
          )
        );
      })
      .map(
        assignment =>
          assignment.accountId,
      );

  return [
    ...new Set(accountIds),
  ].sort();
}

export async function getEventPrimaryAdminRecipients(
  tx: Prisma.TransactionClient,

  eventId: string,

  now: Date,
): Promise<string[]> {
  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },

      select: {
        clubId: true,
      },
    });

  return getEventClubAdminRecipients(
    tx,

    [event.clubId],

    now,
  );
}

export async function getEventParticipatingClubIds(
  tx: Prisma.TransactionClient,

  eventId: string,
): Promise<string[]> {
  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },

      select: {
        clubId: true,

        revision: true,

        collaborators: {
          select: {
            clubId: true,

            status: true,

            acceptedRevision: true,
          },
        },
      },
    });

  return [
    ...new Set([
      event.clubId,

      ...event.collaborators
        .filter(
          collaborator =>
            collaborator.status ===
              'ACCEPTED' &&

            collaborator.acceptedRevision ===
              event.revision,
        )
        .map(
          collaborator =>
            collaborator.clubId,
        ),
    ]),
  ].sort();
}

export async function getEventSupervisorRecipients(
  tx: Prisma.TransactionClient,

  clubIds: readonly string[],
): Promise<string[]> {
  if (clubIds.length === 0) {
    return [];
  }

  const clubs =
    await tx.club.findMany({
      where: {
        id: {
          in: [...clubIds],
        },

        status: 'ACTIVE',

        supervisor: {
          account: {
            status: 'ACTIVE',

            role: 'SUPERVISOR',
          },
        },
      },

      select: {
        supervisor: {
          select: {
            accountId: true,
          },
        },
      },
    });

  return [
    ...new Set(
      clubs.flatMap(
        club =>
          club.supervisor
            ? [club.supervisor.accountId]
            : [],
      ),
    ),
  ].sort();
}

export async function getConfirmedParticipantRecipients(
  tx: Prisma.TransactionClient,

  eventId: string,
): Promise<string[]> {
  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId,

        status: 'CONFIRMED',

        account: {
          role: 'STUDENT',

          status: 'ACTIVE',
        },
      },

      select: {
        accountId: true,
      },
    });

  return [
    ...new Set(
      registrations.map(
        registration =>
          registration.accountId,
      ),
    ),
  ].sort();
}