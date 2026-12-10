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

  /*
   * Combine all requested administrator clubs
   * before resolving their effective administrators.
   */
  const administratorClubIds =
    new Set<string>(
      input.additionalClubAdminIds ?? [],
    );

  let participatingClubIds:
    string[] = [];

  const needsParticipatingClubs =
    input.includeParticipatingAdmins ||
    input.includeParticipatingSupervisors;

  if (needsParticipatingClubs) {
    participatingClubIds =
      await getEventParticipatingClubIds(
        tx,

        input.eventId,
      );
  }

  if (
    input.includeParticipatingAdmins
  ) {
    for (
      const clubId
      of participatingClubIds
    ) {
      administratorClubIds.add(
        clubId,
      );
    }
  } else if (
    input.includePrimaryAdmins
  ) {
    /*
     * Resolve primary ownership explicitly.
     *
     * Participating club IDs are sorted and
     * cannot be used to infer primary ownership.
     */
    const event =
      await tx.event.findUniqueOrThrow({
        where: {
          id: input.eventId,
        },

        select: {
          clubId: true,
        },
      });

    administratorClubIds.add(
      event.clubId,
    );
  }

  /*
   * Resolve all requested administrator groups
   * through a single shared lookup.
   */
  if (
    administratorClubIds.size > 0
  ) {
    const admins =
      await getEventClubAdminRecipients(
        tx,

        [...administratorClubIds],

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

    for (
      const id
      of supervisors
    ) {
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

    for (
      const id
      of participants
    ) {
      accountIds.add(id);
    }
  }

  if (
    accountIds.size === 0 &&
    !input.includeDeanship
  ) {
    return;
  }

  /*
   * Preserve the final active-account check.
   *
   * Explicit recipients and eligible Deanship
   * accounts are resolved collectively.
   */
  const activeRecipients =
    await tx.account.findMany({
      where: {
        OR: [
          {
            id: {
              in: [...accountIds],
            },
          },

          ...(input.includeDeanship
            ? [
                {
                  role:
                    'DEANSHIP' as const,
                },
              ]
            : []),
        ],

        status:
          'ACTIVE',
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