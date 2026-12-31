import type { Prisma } from '../../generated/prisma/client';

import { persistNotification } from './notification-persistence';

type PaymentNotificationOutcome =
  | 'RETRYABLE_FAILURE'
  | 'SIMULATED_TIMEOUT'
  | 'LATE_CAPTURE_RECONCILIATION';

interface PaymentNotificationInput {
  studentId: string;
  paymentId: string;
  attemptId: string;
  outcome: PaymentNotificationOutcome;
  occurredAt: Date;
  eventId?: string | null;
}

export async function notifyPaymentOutcome(
  tx: Prisma.TransactionClient,
  input: PaymentNotificationInput,
): Promise<void> {
  const account = await tx.account.findFirst({
    where: {
      universityStudentId: input.studentId,
      role: 'STUDENT',
      status: 'ACTIVE',
    },
    select: {
      id: true,
    },
  });

  if (!account) {
    return;
  }

  let kind: string;
  let title: string;
  let body: string;

  switch (input.outcome) {
    case 'RETRYABLE_FAILURE':
      kind = 'PAYMENT_FAILED';
      title = 'Payment unsuccessful';
      body =
        'Your payment attempt was unsuccessful. You can retry while your application remains eligible for payment.';
      break;
      case 'SIMULATED_TIMEOUT':
        kind = 'PAYMENT_PROCESSING_TIMEOUT';
        title = 'Payment attempt timed out';
        body =
            'Your simulated payment attempt timed out and was marked unsuccessful. You can retry while your application remains eligible for payment.';
    break;

   case 'LATE_CAPTURE_RECONCILIATION':
  kind = 'PAYMENT_RECONCILIATION_REQUIRED';
  title = 'Payment requires reconciliation';
  body =
    'A successful payment was reported but could not be applied to your application or registration. Financial reconciliation is required. Check your payment history and current application or registration status for updates.';
  break;
  }

  await persistNotification(tx, {
  context: 'PERSONAL',
  recipientAccountId: account.id,
    category: 'PAYMENT',
    kind,
    transitionId: input.attemptId,
    eventId: input.eventId ?? null,
    title,
    body,
    targetReference: `payment:${input.paymentId}`,
    occurredAt: input.occurredAt,
  });
}