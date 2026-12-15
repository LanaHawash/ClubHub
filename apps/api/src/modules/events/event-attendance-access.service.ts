import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

import type {
  EventParticipatingClubInput,
} from './event-organizer-participation.service';

import {
  EventFinanceAccessService,
} from './event-finance-access.service';

export type EventAttendanceAccess =
  | 'PRIMARY_ADMIN'
  | 'COLLABORATOR_ADMIN';

@Injectable()
export class EventAttendanceAccessService {
  constructor(
    private readonly financeAccess:
      EventFinanceAccessService,
  ) {}

  /**
   * Caller must hold the event and participating
   * club locks before checking write permissions.
   */
  async assertCanRecordAttendance(
    tx: Prisma.TransactionClient,
    event: EventParticipatingClubInput,
    accountId: string,
  ): Promise<EventAttendanceAccess> {
    const participatingClubIds =
      getParticipatingEventClubIds(event);

    const orderedClubIds = [
      event.clubId,
      ...participatingClubIds.filter(
        id => id !== event.clubId,
      ),
    ];

    for (const clubId of orderedClubIds) {
      try {
        await this.financeAccess
          .assertPrimaryAdministrator(
            tx,
            clubId,
            accountId,
          );

        return clubId === event.clubId
          ? 'PRIMARY_ADMIN'
          : 'COLLABORATOR_ADMIN';
      } catch (error) {
        if (!(error instanceof ForbiddenException)) {
          throw error;
        }
      }
    }

    throw new ForbiddenException(
      'You are not authorized to record attendance for this event.',
    );
  }

  async assertCanFinalizeAttendance(
    tx: Prisma.TransactionClient,
    event: EventParticipatingClubInput,
    accountId: string,
  ): Promise<void> {
    await this.financeAccess
      .assertPrimaryAdministrator(
        tx,
        event.clubId,
        accountId,
      );
  }

  async assertCanIssueCertificates(
    tx: Prisma.TransactionClient,
    event: EventParticipatingClubInput,
    accountId: string,
  ): Promise<void> {
    await this.assertCanFinalizeAttendance(
      tx,
      event,
      accountId,
    );
  }
}