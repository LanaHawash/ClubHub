import type {
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventNotificationKind,
} from './event-notification-kinds';

import {
  persistIndividualEventNotifications,
  type PersistEventNotificationInput,
} from './event-notification-persistence';

import {
  eventNotificationEventTarget,
} from './event-notification-targets';

import {
  getConfirmedParticipantRecipients,
  getEventClubAdminContextRecipients,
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
administratorRecipients?: readonly {
  accountId: string;
  clubId: string;
}[];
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
  const personalAccountIds = new Set<string>(
    input.accountIds ?? [],
  );

  const staffAccountIds = new Set<string>();

  const administratorClubIds = new Set<string>(
    input.additionalClubAdminIds ?? [],
  );

  let participatingClubIds: string[] = [];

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

  if (input.includeParticipatingAdmins) {
    for (const clubId of participatingClubIds) {
      administratorClubIds.add(clubId);
    }
  } else if (input.includePrimaryAdmins) {
    const event = await tx.event.findUniqueOrThrow({
      where: {
        id: input.eventId,
      },
      select: {
        clubId: true,
      },
    });

    administratorClubIds.add(event.clubId);
  }

 const resolvedAdmins =
  administratorClubIds.size > 0
    ? await getEventClubAdminContextRecipients(
        tx,
        [...administratorClubIds],
        input.occurredAt,
      )
    : [];

const admins = [
  ...new Map(
    [
      ...resolvedAdmins,
      ...(input.administratorRecipients ?? []),
    ].map(admin => [
      `${admin.accountId}:${admin.clubId}`,
      admin,
    ]),
  ).values(),
];

  if (input.includeParticipatingSupervisors) {
    const supervisors =
      await getEventSupervisorRecipients(
        tx,
        participatingClubIds,
      );

    for (const id of supervisors) {
      staffAccountIds.add(id);
    }
  }

  if (input.includeConfirmedParticipants) {
    const participants =
      await getConfirmedParticipantRecipients(
        tx,
        input.eventId,
      );

    for (const id of participants) {
      personalAccountIds.add(id);
    }
  }

  const requestedAccountIds = [
    ...new Set([
      ...personalAccountIds,
      ...staffAccountIds,
      ...admins.map(admin => admin.accountId),
    ]),
  ];

  if (
    requestedAccountIds.length === 0 &&
    !input.includeDeanship
  ) {
    return;
  }

  const activeRecipients =
    await tx.account.findMany({
      where: {
        OR: [
          {
            id: {
              in: requestedAccountIds,
            },
          },
          ...(input.includeDeanship
            ? [
                {
                  role: 'DEANSHIP' as const,
                },
              ]
            : []),
        ],
        status: 'ACTIVE',
      },
      select: {
        id: true,
        role: true,
      },
    });

  const activeAccountIds = new Set(
    activeRecipients.map(account => account.id),
  );

  const sharedContent = {
    eventId: input.eventId,
    kind: input.kind,
    transitionId: input.transitionId,
    occurredAt: input.occurredAt,
    title: input.title,
    body: input.body,
    targetReference:
      input.targetReference ??
      eventNotificationEventTarget(input.eventId),
  };

  const notifications: PersistEventNotificationInput[] = [];

  for (const account of activeRecipients) {
    if (personalAccountIds.has(account.id)) {
      notifications.push({
        ...sharedContent,
        recipientAccountId: account.id,
        context:
          account.role === 'SUPERVISOR' ||
          account.role === 'DEANSHIP'
            ? 'STAFF'
            : 'PERSONAL',
      });
    }

    if (
      staffAccountIds.has(account.id) ||
      (
        input.includeDeanship &&
        account.role === 'DEANSHIP'
      )
    ) {
      notifications.push({
        ...sharedContent,
        recipientAccountId: account.id,
        context: 'STAFF',
      });
    }
  }

  for (const admin of admins) {
    if (!activeAccountIds.has(admin.accountId)) {
      continue;
    }

    notifications.push({
      ...sharedContent,
      recipientAccountId: admin.accountId,
      context: 'CLUB_ADMIN',
      contextClubId: admin.clubId,
    });
  }

  await persistIndividualEventNotifications(
    tx,
    notifications,
  );
}