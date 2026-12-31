import { createHash } from 'node:crypto';

import {
  NotificationCategory,
  NotificationContext,
  Prisma,
} from '../../generated/prisma/client';

export interface PersistNotificationInput {
  recipientAccountId: string;
context?: NotificationContext;

contextClubId?: string | null;
  category: NotificationCategory;

  kind: string;

  transitionId: string;

  eventId?: string | null;

  title: string;

  body: string;

  targetReference?: string | null;

  occurredAt: Date;
}

export interface PersistNotificationsInput
  extends Omit<PersistNotificationInput, 'recipientAccountId'> {
  recipientAccountIds: readonly string[];
}

/**
 * Build a stable identity for a business notification.
 *
 * Content changes must not create another notification
 * for the same durable business transition.
 */
export function buildNotificationDedupKey(
  input: Pick<
    PersistNotificationInput,
    | 'recipientAccountId'
    | 'category'
    | 'kind'
    | 'transitionId'
    | 'eventId'
    | 'context'
    | 'contextClubId'
  >,
): string {
  const identity = JSON.stringify([
    input.recipientAccountId,
    input.category,
    input.kind,
    input.transitionId,
    input.eventId ?? null,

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

  return `notification:${version}:${digest}`;
}

function buildNotificationData(
  input: PersistNotificationInput,
): Prisma.EventNotificationCreateManyInput {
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

  return {
    recipientAccountId: input.recipientAccountId,
    context: input.context ?? null,

contextClubId: input.contextClubId ?? null,

    category: input.category,

    eventId: input.eventId ?? null,

    kind: input.kind,

    title: input.title,

    body: input.body,

    targetReference: input.targetReference ?? null,

    dedupKey: buildNotificationDedupKey(input),

    createdAt: input.occurredAt,
  };
}

/**
 * Persist individualized notifications within the
 * caller's existing business transaction.
 *
 * Inactive recipients are excluded.
 * Existing notification rows are never overwritten.
 */
export async function persistIndividualNotifications(
  tx: Prisma.TransactionClient,

  inputs: readonly PersistNotificationInput[],
): Promise<void> {
  if (inputs.length === 0) {
    return;
  }

  const notificationsByKey = new Map<
    string,
    Prisma.EventNotificationCreateManyInput
  >();

  for (const input of inputs) {
    const data = buildNotificationData(input);

    if (!notificationsByKey.has(data.dedupKey)) {
      notificationsByKey.set(data.dedupKey, data);
    }
  }

  const notifications = [
    ...notificationsByKey.values(),
  ].sort((left, right) =>
    left.dedupKey.localeCompare(right.dedupKey),
  );

  await tx.$executeRaw`
    INSERT INTO "EventNotification" (
      "id",
      "recipientAccountId",
      "context",
      "contextClubId",
      "category",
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
      notice.category::"NotificationCategory",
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
${notifications.map(row => row.category)}::text[],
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
  category,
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

/**
 * Persist a notification for one recipient.
 */
export async function persistNotification(
  tx: Prisma.TransactionClient,

  input: PersistNotificationInput,
): Promise<void> {
  await persistIndividualNotifications(tx, [input]);
}

/**
 * Persist the same notification for multiple recipients.
 */
export async function persistNotifications(
  tx: Prisma.TransactionClient,

  input: PersistNotificationsInput,
): Promise<void> {
  const {
    recipientAccountIds,
    ...notification
  } = input;

  const uniqueRecipientIds = [
    ...new Set(recipientAccountIds),
  ].sort();

  await persistIndividualNotifications(
    tx,
    uniqueRecipientIds.map(recipientAccountId => ({
      ...notification,
      recipientAccountId,
    })),
  );
}