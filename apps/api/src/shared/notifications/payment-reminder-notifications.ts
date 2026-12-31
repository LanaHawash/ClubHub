import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  persistNotification,
} from './notification-persistence';

import {
  buildReminderOccurrenceId,
  getReminderScheduledTime,
  REMINDER_DAY_MS,
} from './reminder-timing';

export interface MembershipPaymentReminderNotification {
  applicationId: string;
  nominationId?: string;
  recipientAccountId: string;
  clubName: string;
  deadline: Date;
  occurredAt: Date;
}

export interface EventPaymentReminderNotification {
  registrationId: string;
  generation: number;
  eventId: string;
  recipientAccountId: string;
  eventTitle: string;
  deadline: Date;
  occurredAt: Date;
}

export async function notifyMembershipPaymentReminder(
  tx: Prisma.TransactionClient,
  input: MembershipPaymentReminderNotification,
): Promise<void> {
  const scheduledFor =
    getReminderScheduledTime(
      input.deadline,
      REMINDER_DAY_MS,
    );

  const transitionId =
    buildReminderOccurrenceId({
      sourceType: input.nominationId ? 'BOARD_NOMINATION' : 'MEMBERSHIP_APPLICATION',

      sourceId: input.nominationId ?? input.applicationId,

      milestone: 'PAYMENT_DUE_24_HOURS',

      scheduledFor,
    });

  await persistNotification(tx, {
  context: 'PERSONAL',
    recipientAccountId:
      input.recipientAccountId,

    category: input.nominationId ? 'BOARD' : 'MEMBERSHIP',

    kind: input.nominationId ? 'BOARD_NOMINATION_EXPIRING_24_HOURS' : 'MEMBERSHIP_PAYMENT_DUE_24_HOURS',

    transitionId,

    title: input.nominationId ? 'Board nomination expires soon' : 'Membership payment due soon',

    body:
      input.nominationId ? `Your board nomination for ${input.clubName} expires within 24 hours. Complete the required membership payment before the deadline.` : `Your membership payment for ${input.clubName} is due within 24 hours. Review your application and complete the payment before the deadline.`,

    targetReference:
      `membership-application:${input.applicationId}`,

    occurredAt: input.occurredAt,
  });
}

export async function notifyEventPaymentReminder(
  tx: Prisma.TransactionClient,
  input: EventPaymentReminderNotification,
): Promise<void> {
  const scheduledFor =
    getReminderScheduledTime(
      input.deadline,
      REMINDER_DAY_MS,
    );

  const transitionId =
    buildReminderOccurrenceId({
      sourceType: 'EVENT_REGISTRATION',

      sourceId:
        `${input.registrationId}:${input.generation}`,

      milestone: 'PAYMENT_DUE_24_HOURS',

      scheduledFor,
    });

  await persistNotification(tx, {
  context: 'PERSONAL',
    recipientAccountId:
      input.recipientAccountId,

    category: 'EVENT',

    kind: 'EVENT_PAYMENT_DUE_24_HOURS',

    transitionId,

    eventId: input.eventId,

    title: 'Event payment due soon',

    body:
      `Your payment for ${input.eventTitle} is due within 24 hours. Review your registration and complete the payment before the deadline.`,

    targetReference:
      `event-registration:${input.registrationId}`,

    occurredAt: input.occurredAt,
  });
}