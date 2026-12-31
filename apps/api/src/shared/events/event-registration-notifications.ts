import type {
  EventRegistration,
  EventRegistrationHistoryKind,
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventNotificationKind,
} from './event-notification-kinds';

import {
  persistEventNotification,
} from './event-notification-persistence';

import {
  eventNotificationRegistrationTarget,
} from './event-notification-targets';

export interface RegistrationNotificationInput {
  registration: EventRegistration;

  kind: EventRegistrationHistoryKind;

  transitionId: string;

  occurredAt: Date;

  reason?: string | null;
}

interface RegistrationNotificationContent {
  kind: EventNotificationKind;

  title: string;

  body: string;
}

function resolveRegistrationNotification(
  input: RegistrationNotificationInput,
): RegistrationNotificationContent | null {
  const {
    registration,

    kind,

    reason,
  } = input;

  switch (kind) {
    case 'CREATED':
      /*
       * Free and organizer registrations are
       * notified by their confirmation transition.
       */
      if (
        registration.status !== 'PENDING_PAYMENT' ||

        registration.participationType !==
          'ATTENDEE'
      ) {
        return null;
      }

      return {
        kind:
          'REGISTRATION_PAYMENT_REQUIRED',

        title:
          'Event payment required',

        body:
          'Your event registration is pending payment. Open your registration to review the amount, deadline and available payment options.',
      };

    case 'CONFIRMED':
      if (
        registration.participationType ===
          'ORGANIZER'
      ) {
        return {
          kind:
            'ORGANIZER_PARTICIPATION_ADDED',

          title:
            'Organizer participation confirmed',

          body:
            'You have been registered as an event organizer. Open the event to review your participation details and invitation, when applicable.',
        };
      }

      /*
       * Paid confirmations have their own
       * payment-specific notification triggers.
       */
      if (
        registration.paymentStatus === 'PAID'
      ) {
        return null;
      }

      return {
        kind:
          'REGISTRATION_CONFIRMED',

        title:
          'Event registration confirmed',

        body:
          'Your event registration is confirmed. Open your registration to review the event and any available invitation.',
      };

    case 'EXPIRED':
      return {
        kind:
          'REGISTRATION_EXPIRED',

        title:
          'Event registration expired',

        body:
          'Your event registration has expired. Open your registration to review its current status.',
      };

    case 'CANCELLED':
      /*
       * Whole-event cancellation has its own
       * notification including refund guidance.
       */
      if (
        reason === 'EVENT_CANCELLED' ||

        registration.endReason ===
          'EVENT_CANCELLED'
      ) {
        return null;
      }

            const endReason =
        reason ?? registration.endReason;

      if (
        endReason === 'VOLUNTARY_WITHDRAWAL' ||
        endReason === 'MATERIAL_CHANGE_WITHDRAWAL'
      ) {
        if (registration.paymentStatus === 'REFUNDED') {
          /*
           * Paid withdrawal completion is communicated
           * through the corresponding refund notification.
           */
          return null;
        }

        return {
          kind: 'WITHDRAWAL_COMPLETED',

          title: 'Event withdrawal completed',

          body: 'Your withdrawal from the event has been completed. Your previous participation is no longer active.',
        };
      }

      if (
        endReason === 'STUDENT_CANCELLED' &&
        registration.confirmedAt !== null &&
        registration.paymentStatus === 'NOT_REQUIRED'
      ) {
        return {
          kind: 'WITHDRAWAL_COMPLETED',

          title: 'Event withdrawal completed',

          body: 'Your withdrawal from the event has been completed. Your previous participation is no longer active.',
        };
      }

      if (reason === 'CAPACITY_FILLED' || registration.endReason === 'CAPACITY_FILLED') {
        return {
          kind: 'REGISTRATION_CANCELLED',
          title: 'Event capacity reached',
          body: 'Your attendee registration could not be confirmed because the event reached its attendance capacity. Open your registration to review its current status and any applicable refund information.',
        };
      }

      return {
        kind:
          'REGISTRATION_CANCELLED',

        title:
          'Event registration cancelled',

        body:
          'Your event registration has been cancelled. Open your registration to review its current status.',
      };

    case 'CONVERTED':
      return {
        kind:
          'ORGANIZER_PARTICIPATION_CONVERTED',

        title:
          'Event participation changed',

        body:
          'Your attendee participation is being converted to organizer participation. Open your registration to review the updated participation and any applicable financial information.',
      };

       case 'REVOKED':
      /*
       * LC11-05:
       * Organizer removal does not generate a standalone
       * notification. Other significant consequences,
       * including invitation revocation and applicable
       * financial transitions, are notified independently.
       */
      return null;

    default:
      return null;
  }
}

/**
 * Persist a notification for an immutable
 * registration lifecycle transition.
 *
 * Caller must supply the persisted history
 * transition identity and occurrence time.
 */
export async function notifyRegistrationTransition(
  tx: Prisma.TransactionClient,

  input: RegistrationNotificationInput,
): Promise<void> {
  const content =
    resolveRegistrationNotification(
      input,
    );

  if (!content) {
    return;
  }

  const recipient =
    await tx.account.findFirst({
      where: {
        id:
          input.registration.accountId,

        role:
          'STUDENT',

        status:
          'ACTIVE',

        universityStudentId: {
          not: null,
        },
      },

      select: {
        id: true,
      },
    });

  if (!recipient) {
    return;
  }

  await persistEventNotification(
    tx,

    {
      recipientAccountId:
  recipient.id,

context: 'PERSONAL',

eventId:
  input.registration.eventId,

      transitionId:
        input.transitionId,

      occurredAt:
        input.occurredAt,

      targetReference:
        eventNotificationRegistrationTarget(
          input.registration.id,
        ),

      ...content,
    },
  );
}