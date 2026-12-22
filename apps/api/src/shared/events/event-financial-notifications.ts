import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  notifyEventTransition,
} from './event-transition-notifications';

import {
  eventNotificationRegistrationTarget,
  eventNotificationWithdrawalTarget,
  eventNotificationRefundTarget,
} from './event-notification-targets';

const financialNotificationContent = {
  CASH_PAYMENT_SELECTED: {
    title: 'Cash payment selected',

    body:
      'A cash payment has been selected for an event registration. Payment must be confirmed before attendance is guaranteed.',

    notifyPrimaryAdmins: true,
  },

  CASH_PAYMENT_CONFIRMED: {
    title: 'Cash payment confirmed',

    body:
      'Your event payment and registration are confirmed. Open your registration to review the event and any available invitation.',

    notifyPrimaryAdmins: false,
  },

  CASH_PAYMENT_DEADLINE_CHANGED: {
  title: 'Cash payment deadline changed',

  body:
    'The deadline for your event cash payment has been shortened following an approved event revision. Open your registration to review the updated payment deadline.',

  notifyPrimaryAdmins: false,
},

  ONLINE_PAYMENT_PROCESSING: {
    title: 'Online payment processing',

    body:
      'Your online event payment is being processed. Your attendance is not confirmed until payment verification succeeds.',

    notifyPrimaryAdmins: false,
  },

  ONLINE_PAYMENT_CONFIRMED: {
    title: 'Online payment confirmed',

    body:
      'Your online payment and event registration are confirmed. Open your registration to review any available invitation.',

    notifyPrimaryAdmins: false,
  },

  ONLINE_PAYMENT_FAILED: {
    title: 'Online payment failed',

    body:
      'Your online event payment was unsuccessful. Open your registration to check its current status and whether another attempt is available.',

    notifyPrimaryAdmins: false,
  },
  ONLINE_PAYMENT_TIMEOUT: {
  title: 'Event payment attempt timed out',

  body:
    'Your simulated event payment attempt timed out and was marked unsuccessful. Open your registration to check its current status and whether another payment attempt is available.',

  notifyPrimaryAdmins: false,
},

  PAYMENT_DEADLINE_EXPIRED: {
    title: 'Event payment deadline expired',

    body:
      'Your event registration expired before payment was confirmed. Open your registration to review its current status.',

    notifyPrimaryAdmins: false,
  },

  PAYMENT_PROCESSING_EXPIRED: {
    title: 'Event payment processing period ended',

    body:
      'Your event registration expired without confirmed payment. An initiated online payment may still have an unresolved financial outcome. Check your event payment history for updates.',

    notifyPrimaryAdmins: false,
  },

  PAYMENT_CAPACITY_INVALIDATED: {
    title: 'Event capacity reached',

    body:
      'The event has reached its attendance capacity. Open your registration to review your payment and participation status.',

    notifyPrimaryAdmins: false,
  },

  PAYMENT_REFUND_REQUIRED: {
    title: 'Event payment requires a refund',

    body:
      'An event payment was received but could not confirm attendee participation. A refund obligation has been recorded. Open the event payment details for the current status.',

    notifyPrimaryAdmins: true,
  },

  WITHDRAWAL_REQUESTED: {
    title: 'Event withdrawal requested',

    body:
      'A participant has requested withdrawal from an event. Open the withdrawal details to review the request.',

    notifyPrimaryAdmins: true,
  },

  WITHDRAWAL_APPROVED: {
    title: 'Event withdrawal approved',

    body:
      'Your withdrawal request has been approved. Open the registration to review the refund process and current participation status.',

    notifyPrimaryAdmins: false,
  },

  WITHDRAWAL_DECLINED: {
    title: 'Event withdrawal declined',

    body:
      'Your withdrawal request has been declined. Open your registration to review your current participation status.',

    notifyPrimaryAdmins: false,
  },

   WITHDRAWAL_EXPIRED: {
    title: 'Event withdrawal expired',

    body:
      'Your withdrawal request or voluntary cash refund collection window has expired. Open your registration to review your current participation and refund status.',

    notifyPrimaryAdmins: false,
  },

  CASH_REFUND_DUE: {
    title: 'Cash refund available',

    body:
      'An event cash refund is due. The participant and authorized primary club administrators should coordinate its collection. Review the refund details for any applicable deadline.',

    notifyPrimaryAdmins: true,
  },

  CASH_REFUND_COMPLETED: {
    title: 'Cash refund completed',

    body:
      'Your event cash refund has been recorded as completed. Open your registration to review its current status.',

    notifyPrimaryAdmins: false,
  },

  ONLINE_REFUND_PROCESSING: {
    title: 'Online refund processing',

    body:
      'Your online event refund is being processed. Open your registration to review its current status.',

    notifyPrimaryAdmins: false,
  },

  ONLINE_REFUND_FAILED: {
    title: 'Online refund requires attention',

    body:
      'An online event refund could not be completed. The refund obligation remains recorded and requires reconciliation or an authorized retry.',

    notifyPrimaryAdmins: true,
  },


    REFUND_RECONCILIATION_REQUIRED: {
    title: 'Refund requires reconciliation',

    body:
      'An event refund requires financial reconciliation. Its completion has not been confirmed in ClubHub. Review the refund details for the current status.',

    notifyPrimaryAdmins: true,
  },

  CANCELLATION_REFUND_REQUIRED: {
    title: 'Event cancellation refund',

    body:
      'A refund obligation has been recorded for your payment following event cancellation. Open the refund details to review its current status.',

    notifyPrimaryAdmins: true,
  },

  ONLINE_REFUND_COMPLETED: {
    title: 'Online refund completed',

    body:
      'Your online event refund has been completed. Open your registration to review its current status.',

    notifyPrimaryAdmins: false,
  },
} as const;

export type EventFinancialNotificationKind =
  keyof typeof financialNotificationContent;

export interface EventFinancialNotificationInput {
  kind: EventFinancialNotificationKind;

  registrationId: string;

  transitionId: string;

  occurredAt: Date;

  withdrawalId?: string;

  refundId?: string;

  withdrawalCompleted?: boolean;
}

/**
 * Persist notifications using the registration's
 * actual owner and primary club.
 *
 * Never accept a client-supplied recipient.
 *
 * Execute inside the underlying business
 * transaction.
 */
export async function notifyEventFinancialTransition(
  tx: Prisma.TransactionClient,

  input: EventFinancialNotificationInput,
): Promise<void> {
  const registration =
    await tx.eventRegistration.findUniqueOrThrow({
      where: {
        id:
          input.registrationId,
      },

      select: {
        id: true,

        eventId: true,

        accountId: true,
      },
    });

  const content =
    financialNotificationContent[
      input.kind
    ];

  const targetReference =
    input.refundId
      ? eventNotificationRefundTarget(
          input.refundId,
        )

      : input.withdrawalId
        ? eventNotificationWithdrawalTarget(
            input.withdrawalId,
          )

        : eventNotificationRegistrationTarget(
            registration.id,
          );

  await notifyEventTransition(
    tx,

    {
      eventId:
        registration.eventId,

      kind:
        input.kind,

      transitionId:
        input.transitionId,

      occurredAt:
        input.occurredAt,

      title:
  input.withdrawalCompleted &&
  (
    input.kind === 'CASH_REFUND_COMPLETED' ||
    input.kind === 'ONLINE_REFUND_COMPLETED'
  )
    ? 'Event withdrawal and refund completed'
    : content.title,

     body:
  input.withdrawalCompleted &&
  (
    input.kind === 'CASH_REFUND_COMPLETED' ||
    input.kind === 'ONLINE_REFUND_COMPLETED'
  )
    ? 'Your event withdrawal has been completed and the associated refund has been recorded as completed. Open your refund details to review the settlement.'
    : content.body,

      targetReference,

      accountIds:
        input.kind === 'WITHDRAWAL_REQUESTED'
          ? []
          : [
              registration.accountId,
            ],

      includePrimaryAdmins:
        content.notifyPrimaryAdmins,
    },
  );
}