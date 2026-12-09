import {
  createHash,
} from 'node:crypto';

import {
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventNotificationKind,
} from './event-notification-kinds';

export interface PersistEventNotificationInput {
  recipientAccountId: string;

  eventId: string;

  kind: EventNotificationKind;

  transitionId: string;

  title: string;

  body: string;

  targetReference: string;

  occurredAt: Date;
}

export interface PersistEventNotificationsInput {
  recipientAccountIds:
    readonly string[];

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
  },
): string {
  const identity =
    JSON.stringify([
      input.recipientAccountId,

      input.eventId,

      input.kind,

      input.transitionId,
    ]);

  const digest =
    createHash('sha256')
      .update(identity, 'utf8')
      .digest('hex');

  return `event-notification:v1:${digest}`;
}

function buildNotificationData(
  input: PersistEventNotificationInput,
): Prisma.EventNotificationCreateManyInput {
  return {
    recipientAccountId:
      input.recipientAccountId,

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
      buildEventNotificationDedupKey(
        input,
      ),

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
      "id", "recipientAccountId", "eventId", "kind", "title", "body",
      "targetReference", "dedupKey", "createdAt"
    )
    SELECT gen_random_uuid(), recipient.id, ${input.eventId}::uuid, ${input.kind},
      ${input.title}, ${input.body}, ${input.targetReference}, recipient.key,
      ${input.occurredAt}::timestamptz
    FROM unnest(${recipientAccountIds}::uuid[], ${dedupKeys}::text[]) AS recipient(id, key)
    ON CONFLICT ("dedupKey") DO NOTHING
  `;
}
