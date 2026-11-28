import { ConflictException } from '@nestjs/common';

import type {
  MembershipApplication,
} from '../../generated/prisma/client';

import type {
  MembershipTransaction,
} from './membership-lock';

import {
  cancelOrdinaryApplication,
} from './membership-lifecycle';

type TransitionOptions = {
  replaceApplicationId?: string;

  confirmNoCashCollected?: boolean;
};

/**
 * Safely replaces an unpaid ordinary application
 * before creating a board nomination.
 *
 * The caller must hold the club, membership settings,
 * and student-club membership locks.
 *
 * This operation must execute inside the same transaction
 * that creates the new nomination and application.
 */
export async function replaceOrdinaryApplicationForNomination(
  tx: MembershipTransaction,

  application: MembershipApplication,

  now: Date,

  options: TransitionOptions,
): Promise<void> {
  if (application.kind !== 'ORDINARY') {
    throw new ConflictException({
      code: 'BOARD_NOMINATION_ALREADY_PENDING',

      message:
        'The candidate already has a pending board nomination.',
    });
  }

  if (application.status !== 'PENDING_PAYMENT') {
    throw new ConflictException({
      code: 'BOARD_APPLICATION_PAYMENT_UNRESOLVED',

      message:
        'The existing payment must be resolved before creating a board nomination.',

      applicationId: application.id,
    });
  }

  const payments = await tx.payment.findMany({
    where: {
      membershipApplicationId: application.id,
    },

    select: {
      id: true,

      method: true,

      status: true,

      amount: true,

      currency: true,

      attempts: {
        select: {
          id: true,

          status: true,
        },
      },
    },
  });

  /*
   * Use a conservative allowlist.
   *
   * Only unpaid cash selections and definitively
   * failed online payments may be replaced.
   */
  for (const payment of payments) {
    const isAwaitingCash =
      payment.method === 'IN_PERSON' &&
      payment.status === 'AWAITING_CASH' &&
      payment.attempts.length === 0;

    const isDefinitivelyFailedOnline =
      payment.method === 'ONLINE' &&
      payment.status === 'FAILED' &&
      payment.attempts.length > 0 &&
      payment.attempts.every(
        attempt => attempt.status === 'FAILED',
      );

    if (
      !isAwaitingCash &&
      !isDefinitivelyFailedOnline
    ) {
      throw new ConflictException({
        code: 'BOARD_APPLICATION_PAYMENT_UNRESOLVED',

        message:
          'The existing payment is not safe to replace. Resolve its financial status before creating a board nomination.',

        applicationId: application.id,
      });
    }
  }

  const awaitingCash = payments.find(
    payment =>
      payment.method === 'IN_PERSON' &&
      payment.status === 'AWAITING_CASH',
  );

  /*
   * Require explicit authorization to replace
   * the exact application.
   */
  if (
    options.replaceApplicationId !==
    application.id
  ) {
    throw new ConflictException({
      code: 'BOARD_APPLICATION_REPLACEMENT_REQUIRED',

      message:
        'The candidate has an unpaid ordinary membership application. Confirm its replacement before creating the board nomination.',

      applicationId: application.id,

      requiresCashConfirmation:
        Boolean(awaitingCash),

      existingApplication: {
        id: application.id,

        status: application.status,

        feeType: application.feeType,

        amount:
          application.quotedAmount.toFixed(2),

        currency: application.currency,

        paymentDeadlineAt:
          application.paymentDeadlineAt,

        paymentMethod:
          awaitingCash
            ? 'IN_PERSON'
            : payments.length > 0
              ? 'ONLINE'
              : null,
      },
    });
  }

  /*
   * An awaiting-cash record does not prove
   * that physical cash was never collected.
   *
   * Require explicit confirmation before
   * canceling it.
   */
  if (
    awaitingCash &&
    options.confirmNoCashCollected !== true
  ) {
    throw new ConflictException({
      code: 'BOARD_APPLICATION_CASH_CONFIRMATION_REQUIRED',

      message:
        'Confirm that no cash has been collected for the existing application before replacing it.',

      applicationId: application.id,
    });
  }

  const result =
    await cancelOrdinaryApplication(
      tx,

      application,

      now,

      'SUPERSEDED_BY_BOARD_NOMINATION',
    );

  if (
    !result.changed ||
    result.status !== 'CANCELED'
  ) {
    throw new ConflictException({
      code: 'BOARD_APPLICATION_REPLACEMENT_CONFLICT',

      message:
        'The existing application changed during replacement. Refresh and try again.',

      applicationId: application.id,
    });
  }
}