import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  persistIndividualEventNotifications,
} from './event-notification-persistence';

import {
  eventNotificationRegistrationTarget,
} from './event-notification-targets';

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

        accountId: true,
      },

      orderBy: {
        id: 'asc',
      },
    });

  // Bulk persistence rechecks active account status in the insert snapshot.
  await persistIndividualEventNotifications(
    tx,

    registrations.map(registration => ({
  recipientAccountId:
    registration.accountId,

  context: 'PERSONAL' as const,

  eventId,

      kind:
        'PAYMENT_CAPACITY_INVALIDATED',

      transitionId:
        `capacity:${transitionId}`,

      occurredAt,

      title:
        'Event capacity reached',

      body:
        'The event has reached its attendance capacity. Open your registration to review your payment and participation status.',

      targetReference:
        eventNotificationRegistrationTarget(
          registration.id,
        ),
    })),
  );
}
