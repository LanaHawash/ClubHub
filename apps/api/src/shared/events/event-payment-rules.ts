import {
  ConflictException,
} from '@nestjs/common';

import type {
  Event,
  EventRegistration,
  Payment,
} from '../../generated/prisma/client';

import {
  evaluateRegistrationAvailability,
} from './event-registration-state';

export function eventPaymentConflict(
  code: string,
  message: string,
): never {
  throw new ConflictException({
    code,
    message,
  });
}

export function assertPendingPaidAttendee(
 registration: Pick<
  EventRegistration,
  | 'participationType'
  | 'status'
  | 'paymentStatus'
  | 'amountDue'
  | 'currency'
>,

): void {
  if (
    registration.participationType !== 'ATTENDEE'
  ) {
    eventPaymentConflict(
      'ORGANIZER_PAYMENT_FORBIDDEN',
      'Organizer participation does not require payment.',
    );
  }

  if (
    registration.status !== 'PENDING_PAYMENT'
  ) {
    eventPaymentConflict(
      'REGISTRATION_NOT_PAYABLE',
      'This registration is not awaiting payment.',
    );
  }

  if (
    !registration.amountDue.isPositive() ||
    registration.currency !== 'ILS'
  ) {
    eventPaymentConflict(
      'INVALID_EVENT_PAYMENT_QUOTE',
      'This registration has no valid payable amount.',
    );
  }

  if (
    !['PENDING', 'FAILED'].includes(
      registration.paymentStatus,
    )
  ) {
    eventPaymentConflict(
      'REGISTRATION_NOT_PAYABLE',
      'The registration payment state is not payable.',
    );
  }
}

export function assertEventPaymentInitiationAllowed(
  event: Pick<
  Event,
  | 'status'
  | 'legacyHistorical'
  | 'registrationOpen'
  | 'registrationFrozenAt'
  | 'cancelledAt'
  | 'registrationDeadlineAt'
  | 'startsAt'
>,
 registration: Pick<
  EventRegistration,
  | 'participationType'
  | 'status'
  | 'paymentStatus'
  | 'amountDue'
  | 'currency'
  | 'paymentDeadlineAt'
>,
  now: Date,
  isFull: boolean,
): void {
  assertPendingPaidAttendee(registration);

  const availability =
    evaluateRegistrationAvailability(
      event,
      now,
      isFull,
    );

  if (!availability.allowed) {
    eventPaymentConflict(
      availability.reason ?? 'EVENT_NOT_OPEN',
      'The event is not currently accepting payments.',
    );
  }

  if (
    !registration.paymentDeadlineAt ||
    registration.paymentDeadlineAt <= now
  ) {
    eventPaymentConflict(
      'PAYMENT_DEADLINE_PASSED',
      'The registration payment deadline has passed.',
    );
  }
}

export function assertEventPaymentMatchesQuote(
  registration: EventRegistration,
  payment: Payment,
): void {
  if (
    payment.membershipApplicationId !== null ||
    payment.eventRegistrationId !== registration.id ||
    payment.eventRegistrationGeneration !==
      registration.generation
  ) {
    eventPaymentConflict(
      'PAYMENT_TARGET_MISMATCH',
      'The payment does not belong to this registration generation.',
    );
  }

  if (
    !payment.amount.equals(
      registration.amountDue,
    ) ||
    payment.currency !== registration.currency
  ) {
    eventPaymentConflict(
      'PAYMENT_QUOTE_MISMATCH',
      'The payment does not match the frozen registration quote.',
    );
  }
}