import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import {
  NotificationContext,
  Prisma,
} from '../../generated/prisma/client';

import type {
  ClubAdminAssignmentsService,
} from '../../modules/clubs/club-admin-assignments.service';

import {
  lockMembershipClub,
} from '../membership/membership-lock';

export interface NotificationScope {
  context?: NotificationContext;
  contextClubId?: string;
}

export async function authorizeNotificationScope(
  tx: Prisma.TransactionClient,
  clubAdminAssignments: ClubAdminAssignmentsService,
  accountId: string,
  scope: NotificationScope = {},
  lockForMutation = false,
): Promise<Prisma.EventNotificationWhereInput> {
  if (
    scope.context !== undefined &&
    !Object.values(NotificationContext).includes(scope.context)
  ) {
    throw new BadRequestException(
      'Invalid notification context.',
    );
  }

  if (scope.context === 'CLUB_ADMIN') {
    if (
      typeof scope.contextClubId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        scope.contextClubId,
      )
    ) {
      throw new BadRequestException(
        'A valid club ID is required for club administrator notifications.',
      );
    }
  } else if (scope.contextClubId !== undefined) {
    throw new BadRequestException(
      'Club ID is only allowed for club administrator notifications.',
    );
  }

  const contextClubId =
    scope.contextClubId?.toLowerCase() ?? null;

  if (lockForMutation) {
    // Follow the existing club -> account -> assignment lock order.
    if (contextClubId !== null) {
      await lockMembershipClub(tx, contextClubId);
    }

    await tx.$queryRaw`
      SELECT "id"
      FROM "Account"
      WHERE "id" = ${accountId}::uuid
      FOR UPDATE
    `;

    if (contextClubId !== null) {
      await tx.$queryRaw`
        SELECT "id"
        FROM "ClubAdminAssignment"
        WHERE "clubId" = ${contextClubId}::uuid
          AND "accountId" = ${accountId}::uuid
          AND "revokedAt" IS NULL
        ORDER BY "id"
        FOR UPDATE
      `;
    }
  }

  const account = await tx.account.findUnique({
    where: {
      id: accountId,
    },
    select: {
      status: true,
      role: true,
    },
  });

  if (!account || account.status !== 'ACTIVE') {
    throw new ForbiddenException(
      'An active account is required.',
    );
  }

   // Administrative notifications require explicit club authorization.
  if (scope.context === 'CLUB_ADMIN') {
    if (
      account.role !== 'STUDENT' ||
      contextClubId === null
    ) {
      throw new ForbiddenException(
        'Club administrator notification access is not authorized.',
      );
    }

    await clubAdminAssignments.assertCanManageClub(
      contextClubId,
      accountId,
      tx,
    );

    return {
      recipientAccountId: accountId,
      context: 'CLUB_ADMIN',
      contextClubId,
      deletedAt: null,
    };
  }

  // Preserve existing notification behavior for non-student accounts.
  if (account.role !== 'STUDENT') {
    return {
      recipientAccountId: accountId,
      deletedAt: null,
    };
  }

  if (
    scope.context !== undefined &&
    scope.context !== 'PERSONAL'
  ) {
    throw new ForbiddenException(
      'Notification context is not authorized.',
    );
  }

  // Students must not receive administrative notifications
  // through their personal dashboard.
  return {
    recipientAccountId: accountId,
    context: 'PERSONAL',
    contextClubId: null,
    deletedAt: null,
  };
}