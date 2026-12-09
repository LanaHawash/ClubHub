import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  notifyEventFinancialTransition,
} from './event-financial-notifications';

/**
 * Notify pending attendees when event capacity
 * becomes unavailable, including attendees
 * without an active online payment attempt.
 *
 * Does not change registrations, payments,
 * refund obligations or attendance capacity.
 *
 * Caller must hold the event row lock and
 * establish that the event is full.
 */
export async function notifyPendingCapacityReached(
  tx: Prisma.TransactionClient,

  eventId: string,

  transitionId: string,

  occurredAt: Date,
): Promise<void> {
  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId,

        status:
          'PENDING_PAYMENT',

        participationType:
          'ATTENDEE',


        account: {
          role:
            'STUDENT',

          status:
            'ACTIVE',

          universityStudentId: {
            not: null,
          },
        },
      },

      select: {
        id: true,

      },

      orderBy: {
        id: 'asc',
      },
    });

  for (const registration of registrations) {
    await notifyEventFinancialTransition(
      tx,

      {
        kind:
          'PAYMENT_CAPACITY_INVALIDATED',

        registrationId:
          registration.id,

        transitionId: `capacity:${transitionId}`,

        occurredAt,
      },
    );
  }
}