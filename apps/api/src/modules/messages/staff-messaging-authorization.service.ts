import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  getLocalBoardDate,
} from '../../shared/membership/board-term';
import { Prisma } from '../../generated/prisma/client';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

export type StaffMessagingContext =
  | 'STUDENT'
  | 'CLUB_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP';

export interface StaffMessagingScope {
  context: StaffMessagingContext;
  clubId?: string;
}

@Injectable()
export class StaffMessagingAuthorizationService {
  constructor(
    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  async assertContextAccess(
    tx: Prisma.TransactionClient,
    accountId: string,
    scope: StaffMessagingScope,
  ): Promise<void> {
    const account = await tx.account.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!account || account.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Account is not active.',
      );
    }

    if (scope.context === 'CLUB_ADMIN') {
      if (!scope.clubId) {
        throw new BadRequestException(
          'Club scope is required.',
        );
      }

      await this.clubAdminAssignments.assertCanManageClub(
        scope.clubId,
        accountId,
        tx,
      );

      return;
    }

    if (scope.clubId !== undefined) {
      throw new BadRequestException(
        'Club scope is not allowed for this context.',
      );
    }

    switch (scope.context) {
      case 'STUDENT':
        if (account.role === 'STUDENT') {
          return;
        }
        break;

      case 'SUPERVISOR':
        if (account.role === 'SUPERVISOR') {
          return;
        }
        break;

      case 'DEANSHIP':
        if (account.role === 'DEANSHIP') {
          return;
        }
        break;
    }

    throw new ForbiddenException(
      'Messaging context is not authorized.',
    );
  }
  async assertStaffRecipientAccess(
  tx: Prisma.TransactionClient,
  senderAccountId: string,
  senderScope: StaffMessagingScope,
  recipientAccountId: string,
  recipientScope: StaffMessagingScope,
): Promise<void> {
 if (
  senderAccountId.toLowerCase() ===
  recipientAccountId.toLowerCase()
) {
    throw new BadRequestException(
      'You cannot start a conversation with yourself.',
    );
  }

  await this.assertContextAccess(
    tx,
    senderAccountId,
    senderScope,
  );

  await this.assertContextAccess(
    tx,
    recipientAccountId,
    recipientScope,
  );

  // Deanship can initiate conversations with
  // any authorized recipient context.
  if (senderScope.context === 'DEANSHIP') {
    return;
  }

  // Club administrators and supervisors
  // can contact Deanship.
  if (
    recipientScope.context === 'DEANSHIP' &&
    (
      senderScope.context === 'CLUB_ADMIN' ||
      senderScope.context === 'SUPERVISOR'
    )
  ) {
    return;
  }

  // Fellow administrators within the same club.
  if (
    senderScope.context === 'CLUB_ADMIN' &&
    recipientScope.context === 'CLUB_ADMIN' &&
    senderScope.clubId?.toLowerCase() ===
    recipientScope.clubId?.toLowerCase()
  ) {
    return;
  }

  // Club administrator contacting their supervisor.
  if (
    senderScope.context === 'CLUB_ADMIN' &&
    recipientScope.context === 'SUPERVISOR'
  ) {
    const club = await tx.club.findFirst({
      where: {
        id: senderScope.clubId,
        status: 'ACTIVE',
        supervisor: {
          is: {
            accountId: recipientAccountId,
          },
        },
      },
      select: { id: true },
    });

    if (club) {
      return;
    }
  }

  // Supervisor contacting an administrator
  // within an assigned club.
  if (
    senderScope.context === 'SUPERVISOR' &&
    recipientScope.context === 'CLUB_ADMIN'
  ) {
    const club = await tx.club.findFirst({
      where: {
        id: recipientScope.clubId,
        status: 'ACTIVE',
        supervisor: {
          is: {
            accountId: senderAccountId,
          },
        },
      },
      select: { id: true },
    });

    if (club) {
      return;
    }
  }
  // Club administrator contacting a participating student.
if (
  senderScope.context === 'CLUB_ADMIN' &&
  recipientScope.context === 'STUDENT' &&
  senderScope.clubId
) {
  const participating =
    await this.isStudentParticipatingInClub(
      tx,
      recipientAccountId,
      senderScope.clubId,
    );

  if (participating) {
    return;
  }
}

  throw new ForbiddenException(
    'You cannot initiate this conversation.',
  );
}

private async isStudentParticipatingInClub(
  tx: Prisma.TransactionClient,
  studentAccountId: string,
  clubId: string,
): Promise<boolean> {
  const account = await tx.account.findUnique({
    where: {
      id: studentAccountId,
    },
    select: {
      universityStudentId: true,
    },
  });

  if (!account?.universityStudentId) {
    return false;
  }

  const now = new Date();

  const membership = await tx.membership.findFirst({
    where: {
      studentId: account.universityStudentId,
      clubId,
      activatedAt: {
        lte: now,
      },
      expiresAt: {
        gt: now,
      },
    },
    select: {
      id: true,
    },
  });

  if (membership) {
    return true;
  }

  const today = getLocalBoardDate(now);

const boardAppointment =
  await tx.boardAppointment.findFirst({
    where: {
      studentId: account.universityStudentId,
      clubId,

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

    select: {
      id: true,
    },
  });

if (boardAppointment) {
  return true;
}

 const registration = await tx.eventRegistration.findFirst({
  where: {
    accountId: studentAccountId,

    status: 'CONFIRMED',

    event: {
      OR: [
        {
          clubId,
        },
        {
          collaborators: {
            some: {
              clubId,
              status: 'ACCEPTED',
            },
          },
        },
      ],
    },
  },

  select: {
    id: true,
  },
});

  return registration !== null;
}

}