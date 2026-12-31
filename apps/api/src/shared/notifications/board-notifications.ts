import type { Prisma } from '../../generated/prisma/client';

import { persistNotification } from './notification-persistence';

export type BoardNotificationKind =
  | 'BOARD_NOMINATION_CREATED'
  | 'BOARD_NOMINATION_PAYMENT_REQUIRED'
  | 'BOARD_NOMINATION_QUALIFIED'
  | 'BOARD_NOMINATION_WITHDRAWN'
  | 'BOARD_APPOINTMENT_CREATED'
  | 'BOARD_APPOINTMENT_TERMINATED'
  | 'CLUB_ADMIN_ACCESS_GRANTED'
  | 'CLUB_ADMIN_ACCESS_REMOVED';

type BoardNotificationInput = {
  recipientAccountId: string;
  kind: BoardNotificationKind;
  sourceId: string;
  title: string;
  body: string;
  targetReference: string;
  occurredAt: Date;
};

export async function notifyBoardTransition(
  tx: Prisma.TransactionClient,
  input: BoardNotificationInput,
): Promise<void> {
  const account = await tx.account.findUnique({
    where: {
      id: input.recipientAccountId,
    },
    select: {
      id: true,
      role: true,
      status: true,
    },
  });

  if (
    !account ||
    account.role !== 'STUDENT' ||
    account.status !== 'ACTIVE'
  ) {
    return;
  }

  await persistNotification(tx, {
    recipientAccountId: account.id,
    context: 'PERSONAL',
    category: 'BOARD',
    kind: input.kind,
    transitionId: `${input.sourceId}:${input.kind}`,
    title: input.title,
    body: input.body,
    targetReference: input.targetReference,
    occurredAt: input.occurredAt,
  });
}