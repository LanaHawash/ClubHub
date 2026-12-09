import {
  Injectable,
} from '@nestjs/common';

import type {
  EventRegistration,
  Payment,
  Prisma,
} from '../../generated/prisma/client';

import {
  getEventCapacity,
} from '../../shared/events/event-capacity';

import {
  eventPaymentConflict,
  assertPendingPaidAttendee,
  assertEventPaymentMatchesQuote,
} from '../../shared/events/event-payment-rules';

import {
  EventRegistrationLifecycleService,
} from '../events/event-registration-lifecycle.service';

import {
  notifyPendingCapacityReached,
} from '../../shared/events/event-capacity-notifications';


@Injectable()
export class EventPaymentConfirmationService {
  constructor(
    private readonly lifecycle:
      EventRegistrationLifecycleService,
  ) {}

  /**
   * The caller must hold the participating club
   * locks and event lock.
   *
   * All authorization, deadline and provider
   * verification must occur before fulfillment.
   */
  async confirm(
    tx: Prisma.TransactionClient,

    input: {
      registration: EventRegistration;
      payment: Payment;
      confirmedAt: Date;
      confirmedByAccountId: string | null;
    },
  ) {
    const {
      registration,
      payment,
      confirmedAt,
      confirmedByAccountId,
    } = input;

    assertEventPaymentMatchesQuote(
      registration,
      payment,
    );

    if (
      payment.status === 'CONFIRMED' &&
      registration.status === 'CONFIRMED' &&
      registration.paymentStatus === 'PAID'
    ) {
      return {
        registration,
        payment,
        alreadyConfirmed: true,
      };
    }

    assertPendingPaidAttendee(registration);

    if (
      registration.accountId ===
      confirmedByAccountId
    ) {
      eventPaymentConflict(
        'SELF_CONFIRMATION_FORBIDDEN',
        'Students cannot confirm their own event payments.',
      );
    }

    if (
      !['AWAITING_CASH', 'PROCESSING'].includes(
        payment.status,
      )
    ) {
      eventPaymentConflict(
        'PAYMENT_NOT_CONFIRMABLE',
        'The payment cannot be confirmed.',
      );
    }

    const event =
      await tx.event.findUniqueOrThrow({
        where: {
          id: registration.eventId,
        },
      });

    if (
      event.status !== 'PUBLISHED' ||
      event.cancelledAt ||
      event.legacyHistorical ||
      !event.startsAt ||
      event.startsAt <= confirmedAt
    ) {
      eventPaymentConflict(
        'EVENT_NOT_OPEN',
        'The event cannot accept payment confirmation.',
      );
    }

    const capacity =
      await getEventCapacity(
        tx,
        event.id,
        event.capacity,
      );

    if (capacity.isFull) {
      eventPaymentConflict(
        'EVENT_FULL',
        'No attendee seats remain.',
      );
    }

    const confirmedPayment =
      await tx.payment.update({
        where: {
          id: payment.id,
        },

        data: {
          status: 'CONFIRMED',

          confirmedAt,

          confirmedByAccountId,
        },
      });

    const confirmedRegistration =
      await tx.eventRegistration.update({
        where: {
          id: registration.id,
        },

        data: {
          status: 'CONFIRMED',

          paymentStatus: 'PAID',

          confirmedAt,
        },
      });

    await this.lifecycle.appendHistory(
      tx,
      {
        registration:
          confirmedRegistration,

        kind: 'CONFIRMED',

        revision:
          registration.registeredRevision ??
          event.revision,

        occurredAt:
          confirmedAt,

        reason:
          'EVENT_PAYMENT_CONFIRMED',
      },
    );

    const updatedCapacity =
      await getEventCapacity(
        tx,
        event.id,
        event.capacity,
      );

    if (updatedCapacity.isFull) {
  const invalidationWhere:
    Prisma.PaymentAttemptWhereInput = {
      payment: {
        eventRegistration: {
          eventId: event.id,
        },

        id: {
          not: payment.id,
        },
      },

      eventInvalidatedAt: null,

      status: {
        in: [
          'INITIATED',

          'PROCESSING',

          'UNKNOWN',
        ],
      },
    };


  await tx.paymentAttempt.updateMany({
    where:
      invalidationWhere,

    data: {
      eventInvalidatedAt:
        confirmedAt,

      eventInvalidationReason:
        'CAPACITY_FILLED',
    },
  });

  await notifyPendingCapacityReached(tx, event.id, `attendee:${confirmedRegistration.id}:${confirmedRegistration.generation}`, confirmedAt);
}

    return {
      registration:
        confirmedRegistration,

      payment:
        confirmedPayment,

      alreadyConfirmed: false,
    };
  }
}