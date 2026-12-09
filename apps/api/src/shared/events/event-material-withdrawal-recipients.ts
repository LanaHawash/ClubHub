import type {
  Prisma,
} from '../../generated/prisma/client';

export async function getMaterialWithdrawalRecipients(
  tx: Prisma.TransactionClient,

  eventId: string,

  revisionId: string,

  now: Date,
): Promise<string[]> {
  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },

      select: {
        id: true,
        status: true,
        revision: true,
        cancelledAt: true,
        legacyHistorical: true,
        registrationOpen: true,
        startsAt: true,
      },
    });

  if (
    event.status !== 'PUBLISHED' ||
    event.cancelledAt ||
    event.legacyHistorical ||
    !event.registrationOpen ||
    !event.startsAt ||
    now >= event.startsAt
  ) {
    return [];
  }

  const revision =
    await tx.eventRevision.findFirst({
      where: {
        id: revisionId,

        eventId,

        state: 'APPLIED',

        proposedRevision:
          event.revision,

        resolvedAt: {
          not: null,
          lte: now,
        },
      },

      select: {
        id: true,
        proposedRevision: true,
        resolvedAt: true,
      },
    });

  if (!revision?.resolvedAt) {
    return [];
  }

  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId,

        status: 'CONFIRMED',

        participationType: 'ATTENDEE',

        registeredRevision: {
          lt: revision.proposedRevision,
        },

        confirmedAt: {
          not: null,
          lte: revision.resolvedAt,
        },

        account: {
          role: 'STUDENT',

          status: 'ACTIVE',

          universityStudentId: {
            not: null,
          },
        },
      },

      select: {
        id: true,

        accountId: true,

        generation: true,

        amountDue: true,

        currency: true,

        paymentStatus: true,
      },

      orderBy: {
        id: 'asc',
      },
    });

  if (registrations.length === 0) {
    return [];
  }

  const registrationIds =
    registrations.map(
      registration => registration.id,
    );

  /*
   * Load financial evidence in batches.
   *
   * Do not execute individual database queries
   * for every confirmed participant.
   */
  const payments =
    await tx.payment.findMany({
      where: {
        eventRegistrationId: {
          in: registrationIds,
        },

        status: {
          in: [
            'PROCESSING',
            'CONFIRMED',
            'REFUND_REQUIRED',
          ],
        },
      },

      include: {
        eventRefund: true,
      },
    });

  const unresolvedAttempts =
    await tx.paymentAttempt.findMany({
      where: {
        payment: {
          eventRegistrationId: {
            in: registrationIds,
          },
        },

        status: {
          in: [
            'INITIATED',
            'PROCESSING',
            'UNKNOWN',
            'LATE_SUCCESS_REFUND_REQUIRED',
          ],
        },
      },

      select: {
        payment: {
          select: {
            eventRegistrationId: true,

            eventRegistrationGeneration:
              true,
          },
        },
      },
    });

  const outstandingRefunds =
    await tx.eventRefund.findMany({
      where: {
        registrationId: {
          in: registrationIds,
        },

        status: {
          in: [
            'REQUIRED',
            'PROCESSING',
            'FAILED',
          ],
        },
      },

      select: {
        registrationId: true,
        paymentId: true,
      },
    });

  const withdrawals =
    await tx.eventWithdrawalRequest.findMany({
      where: {
        registrationId: {
          in: registrationIds,
        },

        OR: [
          {
            status: {
              in: [
                'REQUESTED',
                'APPROVED',
              ],
            },
          },

          {
            kind: 'MATERIAL_CHANGE',

            status: 'COMPLETED',
          },
        ],
      },

      include: {
        refunds: true,
      },
    });

  /*
   * Group database results once, avoiding
   * repeated scans of the complete result sets.
   */
  function groupByRegistration<
    T extends {
      registrationId: string;
    },
  >(items: readonly T[]): Map<string, T[]> {
    const groups = new Map<string, T[]>();

    for (const item of items) {
      const existing =
        groups.get(item.registrationId);

      if (existing) {
        existing.push(item);
      } else {
        groups.set(
          item.registrationId,
          [item],
        );
      }
    }

    return groups;
  }

  const paymentsByRegistration =
    new Map<string, typeof payments>();

  for (const payment of payments) {
    if (!payment.eventRegistrationId) {
      continue;
    }

    const existing =
      paymentsByRegistration.get(
        payment.eventRegistrationId,
      );

    if (existing) {
      existing.push(payment);
    } else {
      paymentsByRegistration.set(
        payment.eventRegistrationId,
        [payment],
      );
    }
  }

  const unresolvedGenerations =
    new Set(
      unresolvedAttempts.map(
        attempt =>
          `${attempt.payment.eventRegistrationId}:${attempt.payment.eventRegistrationGeneration}`,
      ),
    );

  const refundsByRegistration =
    groupByRegistration(
      outstandingRefunds,
    );

  const withdrawalsByRegistration =
    groupByRegistration(
      withdrawals,
    );

  const recipientIds =
    new Set<string>();

  for (const registration of registrations) {
    if (
      unresolvedGenerations.has(
        `${registration.id}:${registration.generation}`,
      )
    ) {
      continue;
    }

    const currentPayments =
      (
        paymentsByRegistration.get(
          registration.id,
        ) ?? []
      ).filter(
        payment =>
          payment.eventRegistrationGeneration ===
          registration.generation,
      );

    /*
     * Outstanding historical refund obligations
     * can also prevent a new withdrawal.
     */
    const registrationRefunds =
      refundsByRegistration.get(
        registration.id,
      ) ?? [];

    const currentWithdrawals =
      (
        withdrawalsByRegistration.get(
          registration.id,
        ) ?? []
      ).filter(
        withdrawal =>
          withdrawal.generation ===
          registration.generation,
      );

    const existingExceptional =
      currentWithdrawals.some(
        withdrawal =>
          withdrawal.kind === 'MATERIAL_CHANGE' &&

          (
            withdrawal.status === 'APPROVED' ||
            withdrawal.status === 'COMPLETED'
          ),
      );

    if (existingExceptional) {
      continue;
    }

    const existingWithdrawals =
      currentWithdrawals.filter(
        withdrawal =>
          withdrawal.status === 'REQUESTED' ||
          withdrawal.status === 'APPROVED',
      );

    const freeConfirmed =
      registration.amountDue.isZero() &&
      registration.paymentStatus ===
        'NOT_REQUIRED';

    const paidConfirmed =
      registration.amountDue.gt(0) &&
      registration.paymentStatus === 'PAID';

    if (!freeConfirmed && !paidConfirmed) {
      continue;
    }

    /*
     * Free confirmed participation.
     */
    if (freeConfirmed) {
      if (
        currentPayments.length > 0 ||
        registrationRefunds.length > 0 ||
        existingWithdrawals.length > 0
      ) {
        continue;
      }

      recipientIds.add(
        registration.accountId,
      );

      continue;
    }

    /*
     * Paid confirmed participation.
     *
     * Exactly one captured payment must match
     * the current registration generation.
     */
    const capturedPayments =
      currentPayments.filter(
        payment =>
          payment.status === 'CONFIRMED' ||
          payment.status === 'REFUND_REQUIRED',
      );

    if (capturedPayments.length !== 1) {
      continue;
    }

    const payment =
      capturedPayments[0];

    if (
      payment.membershipApplicationId !== null ||

      payment.eventRegistrationId !==
        registration.id ||

      payment.eventRegistrationGeneration !==
        registration.generation ||

      !payment.amount.eq(
        registration.amountDue,
      ) ||

      payment.currency !==
        registration.currency
    ) {
      continue;
    }

    const existingRefund =
      payment.eventRefund;

    if (existingRefund) {
      if (
        existingRefund.reason !== 'VOLUNTARY' ||

        existingRefund.registrationId !==
          registration.id ||

        existingRefund.generation !==
          registration.generation ||

        !existingRefund.amount.eq(
          payment.amount,
        ) ||

        existingRefund.currency !==
          payment.currency ||

        existingRefund.method !==
          payment.method ||

        existingRefund.status === 'COMPLETED'
      ) {
        continue;
      }
    }

    if (
      payment.status === 'REFUND_REQUIRED' &&
      !existingRefund
    ) {
      continue;
    }

    const unrelatedRefund =
      registrationRefunds.some(
        refund =>
          refund.paymentId !== payment.id,
      );

    if (unrelatedRefund) {
      continue;
    }

    /*
     * An outstanding voluntary withdrawal
     * may be superseded only when its financial
     * evidence belongs to the same payment.
     */
    const incompatibleWithdrawal =
      existingWithdrawals.some(
        withdrawal =>
          withdrawal.kind !== 'VOLUNTARY' ||

          withdrawal.refunds.some(
            refund =>
              refund.paymentId !== payment.id ||

              refund.status === 'COMPLETED',
          ),
      );

    if (incompatibleWithdrawal) {
      continue;
    }

    recipientIds.add(
      registration.accountId,
    );
  }

  return [...recipientIds].sort();
}