import {
  ConflictException,
} from '@nestjs/common';

import {
  getLocalBoardDate,
} from './board-term';

import type {
  MembershipTransaction,
} from './membership-lock';

interface BoardConflictInput {
  clubId: string;
  studentId: string;
  position: string;
  startDate: Date;
  endDate: Date;
  now: Date;
  excludeAppointmentId?: string;
  excludeNominationId?: string;
}

/**
 * Serialize board appointment and nomination operations
 * for the same student across all clubs.
 */
export async function lockBoardCandidate(
  tx: MembershipTransaction,
  studentId: string,
): Promise<void> {
  const lockKey =
    `clubhub:board-candidate:${studentId}`;

  await tx.$queryRaw<{ locked: boolean }[]>`
    SELECT TRUE AS locked
    FROM pg_advisory_xact_lock(
      hashtextextended(${lockKey}, 0::bigint)
    )
  `;
}

export async function assertNoBoardAppointmentConflict(
  tx: MembershipTransaction,
  input: BoardConflictInput,
): Promise<void> {
  const {
    clubId,
    studentId,
    position,
    startDate,
    endDate,
    now,
  } = input;

  await lockBoardCandidate(
    tx,
    studentId,
  );

  const isPresident =
    position.trim().toLowerCase() ===
    'president';

  /*
   * Student conflicts apply across all clubs.
   * President conflicts apply within the selected club.
   */
  const appointments =
    await tx.boardAppointment.findMany({
      where: {
        OR: [
          { studentId },
          { clubId },
        ],

        ...(input.excludeAppointmentId
          ? {
              id: {
                not: input.excludeAppointmentId,
              },
            }
          : {}),

        startDate: {
          lte: endDate,
        },
      },

      select: {
        clubId: true,
        studentId: true,
        position: true,
        startDate: true,
        endDate: true,
        endedAt: true,
      },
    });

  for (const appointment of appointments) {
    if (
      appointment.endedAt &&
      startDate >=
        getLocalBoardDate(
          appointment.endedAt,
        )
    ) {
      continue;
    }

    const effectiveEnd =
      appointment.endedAt
        ? getLocalBoardDate(
            appointment.endedAt,
          )
        : appointment.endDate;

    const overlaps =
      appointment.startDate <= endDate &&
      (
        !effectiveEnd ||
        effectiveEnd >= startDate
      );

    if (!overlaps) {
      continue;
    }

    const conflictingCandidate =
      appointment.studentId === studentId;

    const conflictingPresident =
      appointment.clubId === clubId &&
      isPresident &&
      appointment.position
        .trim()
        .toLowerCase() === 'president';

    if (conflictingCandidate) {
      throw new ConflictException({
        code: 'BOARD_APPOINTMENT_OVERLAP',

        message:
          appointment.clubId !== clubId
            ? 'This student already holds a board position in another club during the proposed term.'
            : 'This student already holds a board position in this club during the proposed term.',
      });
    }

    if (conflictingPresident) {
      throw new ConflictException({
        code: 'BOARD_APPOINTMENT_OVERLAP',

        message:
          'This club already has a president during the proposed term.',
      });
    }
  }

  /*
   * Pending nominations also reserve the candidate.
   * Check reservations across all clubs.
   */
  const nominations =
    await tx.boardNomination.findMany({
      where: {
        OR: [
          { studentId },
          { clubId },
        ],

        ...(input.excludeNominationId
          ? {
              id: {
                not: input.excludeNominationId,
              },
            }
          : {}),

        status: {
          in: [
            'PENDING_PAYMENT',
            'PAYMENT_PROCESSING',
          ],
        },

        deadlineAt: {
          gt: now,
        },

        proposedStartDate: {
          lte: endDate,
        },

        proposedEndDate: {
          gte: startDate,
        },
      },

      select: {
        clubId: true,
        studentId: true,
        position: true,
      },
    });

  for (const nomination of nominations) {
    if (nomination.studentId === studentId) {
      throw new ConflictException({
        code: 'BOARD_NOMINATION_OVERLAP',

        message:
          nomination.clubId !== clubId
            ? 'This student already has a pending board nomination in another club during the proposed term.'
            : 'This student already has a pending board nomination in this club during the proposed term.',
      });
    }

    const conflictingPresident =
      nomination.clubId === clubId &&
      isPresident &&
      nomination.position
        .trim()
        .toLowerCase() === 'president';

    if (conflictingPresident) {
      throw new ConflictException({
        code: 'BOARD_NOMINATION_OVERLAP',

        message:
          'The president position is already reserved by another active nomination.',
      });
    }
  }
}