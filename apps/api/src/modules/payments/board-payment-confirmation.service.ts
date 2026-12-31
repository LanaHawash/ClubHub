import {
  Injectable,
  ConflictException,
} from '@nestjs/common';

import type {
  MembershipApplication,
  Payment,
} from '../../generated/prisma/client';

import type {
  MembershipTransaction,
} from '../../shared/membership/membership-lock';

import {
  assertBoardNominationPayable,
} from '../../shared/membership/board-nomination-payable';

import {
  evaluateBoardMembershipCoverage,
} from '../../shared/membership/board-membership-coverage';
import {
  notifyBoardTransition,
} from '../../shared/notifications/board-notifications';
interface ConfirmBoardPaymentInput {
  application: MembershipApplication;

  payment: Payment;

  confirmedAt: Date;

  confirmedByAccountId: string | null;

  qualificationAt?: Date;
}

@Injectable()
export class BoardPaymentConfirmationService {
  /**
   * Finalizes an authorized board nomination cash payment.
   *
   * The caller must:
   * - Open the transaction.
   * - Acquire membership locks.
   * - Verify active Deanship authorization.
   * - Verify the candidate's academic eligibility.
   */
 async confirmBoardCashPayment(
  tx: MembershipTransaction,
  input: ConfirmBoardPaymentInput,
) {
  if (
    input.payment.method !== 'IN_PERSON' ||
    input.payment.provider !== 'MANUAL' ||
    !input.confirmedByAccountId
  ) {
    throw new ConflictException(
      'Invalid board nomination cash confirmation.',
    );
  }

  return this.confirmBoardPayment(
    tx,
    input,
  );
}

async confirmBoardPayment(
  tx: MembershipTransaction,
  input: ConfirmBoardPaymentInput,
) {
    const {
      application,
      payment,
      confirmedAt,
      confirmedByAccountId,
    } = input;
    const qualificationAt =
  input.qualificationAt ?? confirmedAt;

const isOnline =
  payment.method === 'ONLINE';

const expectedPaymentStatus =
  isOnline
    ? 'PROCESSING'
    : 'AWAITING_CASH';

const expectedApplicationStatus =
  isOnline
    ? 'PAYMENT_PROCESSING'
    : 'PENDING_PAYMENT';

const expectedNominationStatus =
  isOnline
    ? 'PAYMENT_PROCESSING'
    : 'PENDING_PAYMENT';

    if (
      application.kind !== 'BOARD_ONBOARDING' ||
      !application.boardNominationId
    ) {
      throw new ConflictException(
        'A board nomination application is required.',
      );
    }

    if (
  payment.membershipApplicationId !==
    application.id ||

  payment.eventRegistrationId !== null
) {
  throw new ConflictException(
    'Invalid board nomination payment.',
  );
}

if (isOnline) {
  if (
    payment.provider === 'MANUAL' ||
    confirmedByAccountId !== null
  ) {
    throw new ConflictException(
      'Invalid online nomination confirmation.',
    );
  }
} else {
  if (
    payment.method !== 'IN_PERSON' ||
    payment.provider !== 'MANUAL' ||
    !confirmedByAccountId
  ) {
    throw new ConflictException(
      'Invalid cash nomination confirmation.',
    );
  }
}

    if (
      !payment.amount.equals(
        application.quotedAmount,
      ) ||

      payment.currency !== application.currency
    ) {
      throw new ConflictException({
        code: 'PAYMENT_AMOUNT_MISMATCH',

        message:
          'The payment does not match the nomination quote.',
      });
    }

    /*
     * Repeated confirmation must preserve the original
     * membership, appointment and confirming actor.
     */
    if (
      application.status === 'PAID' &&
      payment.status === 'CONFIRMED'
    ) {
      const nomination =
        await tx.boardNomination.findUniqueOrThrow({
          where: {
            id: application.boardNominationId,
          },
        });

      const membership =
        await tx.membership.findUnique({
          where: {
            sourceApplicationId: application.id,
          },
        });

      if (
        nomination.status !== 'QUALIFIED' ||

        !nomination.boardAppointmentId ||

        !membership ||

        membership.sourcePaymentId !== payment.id ||

        membership.clubId !== application.clubId ||

        membership.studentId !== application.studentId
      ) {
        throw new ConflictException(
          'Confirmed nomination records are inconsistent.',
        );
      }

      const appointment =
        await tx.boardAppointment.findUniqueOrThrow({
          where: {
            id: nomination.boardAppointmentId,
          },
        });

      return {
        payment,

        application,

        membership,

        appointment,

        nomination,

        alreadyConfirmed: true,
      };
    }

    if (
        payment.status !== expectedPaymentStatus ||
        application.status !== expectedApplicationStatus
        ) {
      throw new ConflictException({
        code: 'PAYMENT_NOT_CONFIRMABLE',

        message:
  'The nomination payment is not confirmable in its current state.',
      });
    }

    /*
     * Recalculate actual membership coverage at
     * confirmation time.
     */
    const validation =
  await assertBoardNominationPayable(
    tx,
    application,
    qualificationAt,
    {
      allowProcessing: isOnline,

      paymentOccurredAt: confirmedAt,
    },
  );

    const {
      nomination,

      membershipPlan,

      period,

      effectiveStartDate,

      effectiveEndDate,
    } = validation;

    /*
     * Confirm the payment.
     */
    const paymentUpdated =
      await tx.payment.updateMany({
        where: {
          id: payment.id,

          status: expectedPaymentStatus,
        },

        data: {
          status: 'CONFIRMED',

          confirmedAt,

          confirmedByAccountId,
        },
      });

    if (paymentUpdated.count !== 1) {
      throw new ConflictException(
        'The payment state changed during confirmation.',
      );
    }

    /*
     * Mark the application paid.
     */
    const applicationUpdated =
      await tx.membershipApplication.updateMany({
        where: {
          id: application.id,

          status: expectedApplicationStatus,
        },

        data: {
          status: 'PAID',

          paidAt: confirmedAt,

          endReason: null,

          canceledAt: null,

          processingGraceEndsAt: null,
        },
      });

    if (applicationUpdated.count !== 1) {
      throw new ConflictException(
        'The application state changed during confirmation.',
      );
    }

    /*
     * Immediate activation or prepaid renewal.
     *
     * The membership number is automatically generated
     * by the existing PostgreSQL default.
     */
    const membership =
      await tx.membership.create({
        data: {
          clubId: application.clubId,

          studentId: application.studentId,

          sourceApplicationId: application.id,

          sourcePaymentId: payment.id,

          activatedAt:
            membershipPlan.projectedActivatedAt,

          expiresAt:
            membershipPlan.projectedExpiresAt,

          confirmedPaymentAt: confirmedAt,
        },
      });

    /*
     * Confirm the persisted membership records
     * actually cover the required board term.
     */
    const finalCoverage =
      await evaluateBoardMembershipCoverage(
        tx,
        application.clubId,
        application.studentId,
        period,
      );

    if (!finalCoverage.fullyCovered) {
      throw new ConflictException({
        code: 'BOARD_COVERAGE_NOT_SATISFIED',

        message:
          'The resulting membership does not cover the board term.',
      });
    }

    /*
     * Only now may the official appointment exist.
     */
    const appointment =
      await tx.boardAppointment.create({
        data: {
          clubId: application.clubId,

          studentId: application.studentId,

          position: nomination.position,

          startDate: effectiveStartDate,

          endDate: effectiveEndDate,
        },
      });

    /*
     * Qualify the original nomination and link it
     * to its official board appointment.
     */
    const nominationUpdated =
      await tx.boardNomination.updateMany({
        where: {
          id: nomination.id,

          status: expectedNominationStatus,

          boardAppointmentId: null,
        },

        data: {
          status: 'QUALIFIED',

          qualifiedAt: qualificationAt,

          boardAppointmentId: appointment.id,
        },
      });

    if (nominationUpdated.count !== 1) {
      throw new ConflictException(
        'The nomination state changed during qualification.',
      );
    }
const notificationStudent =
  await tx.universityStudent.findUnique({
    where: {
      id: application.studentId,
    },
    select: {
      account: {
        select: {
          id: true,
        },
      },
    },
  });

const notificationClub =
  await tx.club.findUniqueOrThrow({
    where: {
      id: application.clubId,
    },
    select: {
      name: true,
    },
  });

if (notificationStudent?.account) {
  await notifyBoardTransition(tx, {
    recipientAccountId: notificationStudent.account.id,
    kind: 'BOARD_NOMINATION_QUALIFIED',
    sourceId: nomination.id,
    title: 'Board nomination qualified',
    body: `Your board nomination for ${nomination.position} in ${notificationClub.name} has qualified following successful membership payment.`,
    targetReference: `board-nomination:${nomination.id}`,
    occurredAt: qualificationAt,
  });

  await notifyBoardTransition(tx, {
    recipientAccountId: notificationStudent.account.id,
    kind: 'BOARD_APPOINTMENT_CREATED',
    sourceId: appointment.id,
    title: 'Board appointment created',
    body: `You have been appointed as ${nomination.position} in ${notificationClub.name}.`,
    targetReference: `board-appointment:${appointment.id}`,
    occurredAt: qualificationAt,
  });
}
    const confirmedPayment =
      await tx.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    const paidApplication =
      await tx.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    const qualifiedNomination =
      await tx.boardNomination.findUniqueOrThrow({
        where: {
          id: nomination.id,
        },
      });

    return {
      payment: confirmedPayment,

      application: paidApplication,

      membership,

      appointment,

      nomination: qualifiedNomination,

      alreadyConfirmed: false,
    };
  }
}