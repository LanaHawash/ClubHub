import {
  createHash,
} from 'node:crypto';

import {
  NotificationContext,
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventNotificationKind,
} from './event-notification-kinds';

export interface PersistEventNotificationsInput {
  recipientAccountIds:
    readonly string[];

  context?: NotificationContext;
  contextClubId?: string | null;

  eventId: string;

  kind: EventNotificationKind;

  transitionId: string;

  title: string;

  body: string;

  targetReference: string;

  occurredAt: Date;
}
export interface PersistEventNotificationInput {
  recipientAccountId: string;

  context?: NotificationContext;
  contextClubId?: string | null;

  eventId: string;
  kind: EventNotificationKind;

  transitionId: string;

  title: string;

  body: string;

  targetReference: string;

  occurredAt: Date;
}

/**
 * Notification identity depends on the
 * recipient and durable business transition.
 *
 * Repeated callbacks and repeated lifecycle
 * reconciliation cannot create duplicate rows.
 */
export function buildEventNotificationDedupKey(
  input: {
    recipientAccountId: string;
    eventId: string;
    kind: EventNotificationKind;
    transitionId: string;
    context?: NotificationContext;
    contextClubId?: string | null;
  },
): string {
  const identity = JSON.stringify([
    input.recipientAccountId,
    input.eventId,
    input.kind,
    input.transitionId,

    ...(input.context
      ? [
          input.context,
          input.contextClubId ?? null,
        ]
      : []),
  ]);

  const digest = createHash('sha256')
    .update(identity, 'utf8')
    .digest('hex');

  const version = input.context ? 'v2' : 'v1';

  return `event-notification:${version}:${digest}`;
}
function validateNotificationContext(
  input: {
    context?: NotificationContext;
    contextClubId?: string | null;
  },
): void {
  if (
    input.context === 'CLUB_ADMIN' &&
    !input.contextClubId
  ) {
    throw new Error(
      'Club administrator notifications require a club ID.',
    );
  }

  if (
    input.context !== 'CLUB_ADMIN' &&
    input.contextClubId != null
  ) {
    throw new Error(
      'Only club administrator notifications may have a club ID.',
    );
  }
}
function buildNotificationData(
  input: PersistEventNotificationInput,
): Prisma.EventNotificationCreateManyInput {
  validateNotificationContext(input);

  return {
    recipientAccountId:
      input.recipientAccountId,

    context:
      input.context ?? null,

    contextClubId:
      input.contextClubId ?? null,

    eventId:
      input.eventId,

    kind:
      input.kind,

    title:
      input.title,

    body:
      input.body,

    targetReference:
      input.targetReference,

    dedupKey:
      buildEventNotificationDedupKey(input),

    createdAt:
      input.occurredAt,
  };
}

/**
 * Persist one notification inside the caller's
 * business transaction.
 *
 * The first notification's content, timestamp
 * and read state are preserved on retries.
 */
export async function persistEventNotification(
  tx: Prisma.TransactionClient,

  input: PersistEventNotificationInput,
): Promise<void> {
  await tx.eventNotification.createMany({
    data: [
      buildNotificationData(
        input,
      ),
    ],

    skipDuplicates: true,
  });
}

/**
 * Persist a transition notification for
 * multiple recipients using one bulk operation.
 */
export async function persistEventNotifications(
  tx: Prisma.TransactionClient,

  input: PersistEventNotificationsInput,
): Promise<void> {
    validateNotificationContext(input);
  const recipientAccountIds = [
    ...new Set(
      input.recipientAccountIds,
    ),
  ].sort();

  if (
    recipientAccountIds.length === 0
  ) {
    return;
  }

  if (recipientAccountIds.length === 1) {
    await persistEventNotification(tx, { ...input, recipientAccountId: recipientAccountIds[0] });
    return;
  }

  const dedupKeys = recipientAccountIds.map(recipientAccountId =>
    buildEventNotificationDedupKey({ ...input, recipientAccountId }),
  );

  // Bind shared content once and keep recipient IDs paired with their existing dedup keys.
   await tx.$executeRaw`
    INSERT INTO "EventNotification" (
      "id",
      "recipientAccountId",
      "context",
      "contextClubId",
      "eventId",
      "kind",
      "title",
      "body",
      "targetReference",
      "dedupKey",
      "createdAt"
    )
    SELECT
      gen_random_uuid(),
      recipient.id,
      ${input.context ?? null}::"NotificationContext",
      ${input.contextClubId ?? null}::uuid,
      ${input.eventId}::uuid,
      ${input.kind},
      ${input.title},
      ${input.body},
      ${input.targetReference},
      recipient.key,
      ${input.occurredAt}::timestamptz
    FROM unnest(
      ${recipientAccountIds}::uuid[],
      ${dedupKeys}::text[]
    ) AS recipient(id, key)
    ON CONFLICT ("dedupKey") DO NOTHING
  `;
}

/**
 * Persist notifications with individualized
 * recipients and target references.
 *
 * All notifications remain inside the caller's
 * business transaction.
 *
 * Existing deduplication identities and read
 * states are preserved.
 */
export async function persistIndividualEventNotifications(
  tx: Prisma.TransactionClient,

  inputs: readonly PersistEventNotificationInput[],
): Promise<void> {
  if (inputs.length === 0) {
    return;
  }

  const notificationsByKey =
    new Map<
      string,
      Prisma.EventNotificationCreateManyInput
    >();

  for (const input of inputs) {
    const data =
      buildNotificationData(input);

    /*
     * Preserve the first notification associated
     * with each durable transition identity.
     */
    if (
      !notificationsByKey.has(
        data.dedupKey,
      )
    ) {
      notificationsByKey.set(
        data.dedupKey,

        data,
      );
    }
  }

  /*
   * Deterministic ordering reduces inconsistent
   * insertion ordering between repeated callers.
   */
  const notifications = [
    ...notificationsByKey.values(),
  ].sort((left, right) =>
    left.dedupKey.localeCompare(
      right.dedupKey,
    ),
  );

  // Resolve active accounts in the insert statement's snapshot.
    await tx.$executeRaw`
    INSERT INTO "EventNotification" (
      "id",
      "recipientAccountId",
      "context",
      "contextClubId",
      "eventId",
      "kind",
      "title",
      "body",
      "targetReference",
      "dedupKey",
      "createdAt"
    )
    SELECT
      gen_random_uuid(),
      notice.recipient,
      notice.context::"NotificationContext",
      notice.context_club,
      notice.event,
      notice.kind,
      notice.title,
      notice.body,
      notice.target,
      notice.key,
      notice.created
    FROM unnest(
      ${notifications.map(row => row.recipientAccountId)}::uuid[],
      ${notifications.map(row => row.context ?? null)}::text[],
      ${notifications.map(row => row.contextClubId ?? null)}::uuid[],
      ${notifications.map(row => row.eventId)}::uuid[],
      ${notifications.map(row => row.kind)}::text[],
      ${notifications.map(row => row.title)}::text[],
      ${notifications.map(row => row.body)}::text[],
      ${notifications.map(row => row.targetReference)}::text[],
      ${notifications.map(row => row.dedupKey)}::text[],
      ${notifications.map(row => row.createdAt)}::timestamptz[]
    ) WITH ORDINALITY AS notice(
      recipient,
      context,
      context_club,
      event,
      kind,
      title,
      body,
      target,
      key,
      created,
      position
    )
    JOIN "Account" AS account
      ON account.id = notice.recipient
    WHERE account.status = 'ACTIVE'
    ORDER BY notice.position
    ON CONFLICT ("dedupKey") DO NOTHING
  `;
}
