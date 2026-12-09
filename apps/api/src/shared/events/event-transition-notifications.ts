import type {
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventNotificationKind,
} from './event-notification-kinds';

import {
  persistEventNotifications,
} from './event-notification-persistence';

import {
  eventNotificationEventTarget,
} from './event-notification-targets';

import {
  getConfirmedParticipantRecipients,

  getEventClubAdminRecipients,


  getEventParticipatingClubIds,

  getEventPrimaryAdminRecipients,

  getEventSupervisorRecipients,
} from './event-notification-recipients';

export interface EventTransitionNotificationInput {
  eventId: string;

  kind: EventNotificationKind;

  transitionId: string;

  occurredAt: Date;

  title: string;

  body: string;

  targetReference?: string;

  accountIds?: readonly string[];

  additionalClubAdminIds?: readonly string[];

  includePrimaryAdmins?: boolean;

  includeParticipatingAdmins?: boolean;

  includeParticipatingSupervisors?: boolean;

  includeDeanship?: boolean;

  includeConfirmedParticipants?: boolean;
}

/**
 * Resolve recipients from actual business records
 * and persist one deduplicated notification per
 * recipient.
 *
 * Caller must execute inside the underlying
 * business transaction.
 */
export async function notifyEventTransition(
  tx: Prisma.TransactionClient,

  input: EventTransitionNotificationInput,
): Promise<void> {
  const accountIds =
    new Set<string>(
      input.accountIds ?? [],
    );

  let participatingClubIds:
    string[] = [];

  if (
    input.includeParticipatingAdmins ||

    input.includeParticipatingSupervisors
  ) {
    participatingClubIds =
      await getEventParticipatingClubIds(
        tx,

        input.eventId,
      );
  }

  if (
    input.includeParticipatingAdmins
  ) {
    const admins =
      await getEventClubAdminRecipients(
        tx,

        participatingClubIds,

        input.occurredAt,
      );

    for (const id of admins) {
      accountIds.add(id);
    }
  } else if (
    input.includePrimaryAdmins
  ) {
    const admins =
      await getEventPrimaryAdminRecipients(
        tx,

        input.eventId,

        input.occurredAt,
      );

    for (const id of admins) {
      accountIds.add(id);
    }
  }

  if (
    input.additionalClubAdminIds?.length
  ) {
    const admins =
      await getEventClubAdminRecipients(
        tx,

        input.additionalClubAdminIds,

        input.occurredAt,
      );

    for (const id of admins) {
      accountIds.add(id);
    }
  }

  if (
    input.includeParticipatingSupervisors
  ) {
    const supervisors =
      await getEventSupervisorRecipients(
        tx,

        participatingClubIds,
      );

    for (const id of supervisors) {
      accountIds.add(id);
    }
  }

  if (
    input.includeConfirmedParticipants
  ) {
    const participants =
      await getConfirmedParticipantRecipients(
        tx,

        input.eventId,
      );

    for (const id of participants) {
      accountIds.add(id);
    }
  }

  if (accountIds.size === 0 && !input.includeDeanship) {
    return;
  }

  const activeRecipients =
    await tx.account.findMany({
      where: {
        OR: [
          { id: { in: [...accountIds] } },
          ...(input.includeDeanship ? [{ role: 'DEANSHIP' as const }] : []),
        ],

        status: 'ACTIVE',
      },

      select: {
        id: true,
      },
    });

  await persistEventNotifications(
    tx,

    {
      recipientAccountIds:
        activeRecipients.map(
          account => account.id,
        ),

      eventId:
        input.eventId,

      kind:
        input.kind,

      transitionId:
        input.transitionId,

      occurredAt:
        input.occurredAt,

      title:
        input.title,

      body:
        input.body,

      targetReference:
        input.targetReference ??
        eventNotificationEventTarget(
          input.eventId,
        ),
    },
  );
}