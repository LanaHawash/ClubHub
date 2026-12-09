import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

import type {
  EventParticipatingClubInput,
} from './event-organizer-participation.service';

export type EventFinanceAccess =
  | 'PRIMARY_ADMIN'
  | 'COLLABORATOR_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP';

@Injectable()
export class EventFinanceAccessService {
  constructor(
    private readonly adminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  async resolveReadAccess(
    tx: Prisma.TransactionClient,

    event: EventParticipatingClubInput,

    accountId: string,
  ): Promise<EventFinanceAccess> {
    const account =
      await tx.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          role: true,

          status: true,
        },
      });

    if (
      !account ||

      account.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'An active account is required.',
      );
    }

    const participatingClubIds =
      getParticipatingEventClubIds(
        event,
      );

    if (account.role === 'DEANSHIP') {
      return 'DEANSHIP';
    }

    if (account.role === 'SUPERVISOR') {
      const supervisedClub =
        await tx.club.findFirst({
          where: {
            id: {
              in: participatingClubIds,
            },

            status: 'ACTIVE',

            supervisor: {
              accountId,
            },
          },

          select: {
            id: true,
          },
        });

      if (supervisedClub) {
        return 'SUPERVISOR';
      }
    }

    if (account.role === 'STUDENT') {
      const orderedClubIds = [
        event.clubId,

        ...participatingClubIds.filter(
          id => id !== event.clubId,
        ),
      ];

      for (const clubId of orderedClubIds) {
        try {
          await this.adminAssignments
            .assertCanManageClub(
              clubId,

              accountId,

              tx,
            );

          return clubId === event.clubId
            ? 'PRIMARY_ADMIN'
            : 'COLLABORATOR_ADMIN';

        } catch (error) {
          if (
            !(error instanceof ForbiddenException)
          ) {
            throw error;
          }
        }
      }
    }

    throw new ForbiddenException(
      'You are not authorized to view this event’s finances.',
    );
  }

  /**
   * The caller must already hold the event
   * and participating club locks.
   */
  async assertPrimaryAdministrator(
    tx: Prisma.TransactionClient,

    primaryClubId: string,

    accountId: string,
  ): Promise<void> {
    await tx.$queryRaw<
      { id: string }[]
    >`
      SELECT "id"
      FROM "Account"
      WHERE "id" = ${accountId}::uuid
      FOR UPDATE
    `;

    const assignment =
      await this.adminAssignments
        .assertCanManageClub(
          primaryClubId,

          accountId,

          tx,
        );

    await tx.$queryRaw<
      { id: string }[]
    >`
      SELECT "id"
      FROM "ClubAdminAssignment"
      WHERE "id" = ${assignment.id}::uuid
      FOR UPDATE
    `;

    const currentAssignment =
      await tx.clubAdminAssignment
        .findUniqueOrThrow({
          where: {
            id: assignment.id,
          },
        });

    await tx.$queryRaw<
      { id: string }[]
    >`
      SELECT "id"
      FROM "BoardAppointment"
      WHERE "id" =
        ${currentAssignment.boardAppointmentId}::uuid
      FOR UPDATE
    `;

    await this.adminAssignments
      .assertCanManageClub(
        primaryClubId,

        accountId,

        tx,
      );
  }
}