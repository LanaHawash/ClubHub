import { notifyEventTransition } from '../../shared/events/event-transition-notifications';
import { notifyEventFinancialTransition } from '../../shared/events/event-financial-notifications';

import {
  ConflictException,
  Injectable,
} from '@nestjs/common';

import type {
  Event,
  Prisma,
} from '../../generated/prisma/client';

import {
  EventRegistrationLifecycleService,
} from './event-registration-lifecycle.service';

import {
  revokeRegistrationInvitations,
} from '../../shared/events/event-invitation-lifecycle';

@Injectable()
export class EventCancellationSettlementService {
  constructor(
    private readonly lifecycle:
      EventRegistrationLifecycleService,
  ) {}

  /**
   * The caller must hold the participating club
   * locks and the event row lock.
   *
   * The caller must also verify active Deanship
   * authorization before invoking this method.
   */
  async cancelUnderEventLock(
    tx: Prisma.TransactionClient,

    event: Event,

    actorId: string,

    reason: string,

    now: Date,
  ) {
    if (event.status === 'CANCELLED') {
      return {
        event,
        alreadyCancelled: true,
        cancelledRegistrations: 0,
        outstandingRefunds: 0,
      };
    }

    if (
      event.status !== 'PUBLISHED' ||
      event.legacyHistorical ||
      event.cancelledAt ||
      !event.startsAt
    ) {
      throw new ConflictException({
        code: 'EVENT_CANCELLATION_NOT_ALLOWED',

        message:
          'This event cannot be cancelled through the published event workflow.',
      });
    }

    const conclusion =
      event.endsAt ?? event.startsAt;

    if (now >= conclusion) {
      throw new ConflictException({
        code: 'EVENT_ALREADY_CONCLUDED',

        message:
          'An event cannot ordinarily be cancelled after its conclusion.',
      });
    }

    if (!reason.trim()) {
      throw new ConflictException({
        code: 'CANCELLATION_REASON_REQUIRED',

        message:
          'A cancellation reason is required.',
      });
    }

    const cancelledEvent =
      await tx.event.update({
        where: {
          id: event.id,
        },

        data: {
          status: 'CANCELLED',

          cancelledAt: now,

          cancelledByAccountId:
            actorId,

          cancellationReason:
            reason.trim(),

          registrationOpen: false,

          registrationFrozenAt: null,
        },
      });

    /*
     * Cancel outstanding material revision proposals.
     * Preserve historical applied/rejected proposals.
     */
    const revisions =
      await tx.eventRevision.findMany({
        where: {
          eventId: event.id,

          state: {
            in: [
              'DRAFT',
              'AWAITING_COLLABORATORS',
              'PENDING_APPROVAL',
            ],
          },
        },

        select: {
          id: true,
        },
      });

    const revisionIds =
      revisions.map(
        revision => revision.id,
      );

    if (revisionIds.length > 0) {
      await tx.eventApproval.updateMany({
        where: {
          eventRevisionId: {
            in: revisionIds,
          },

          status: 'PENDING',
        },

        data: {
          status: 'SUPERSEDED',

          supersededAt: now,
        },
      });

      await tx.eventRevision.updateMany({
        where: {
          id: {
            in: revisionIds,
          },
        },

        data: {
          state: 'SUPERSEDED',

          resolvedAt: now,
        },
      });
    }

    /*
     * Invalidate access credentials immediately,
     * including organizer invitations.
     */
        const activeInvitationRegistrations =
      await tx.eventInvitation.findMany({
        where: {
          eventId: event.id,
          revokedAt: null,
        },

        select: {
          registrationId: true,
        },

        distinct: ['registrationId'],

        orderBy: {
          registrationId: 'asc',
        },
      });

    for (const invitation of activeInvitationRegistrations) {
      await revokeRegistrationInvitations(
        tx,
        invitation.registrationId,
        now,
      );
    }

    /*
     * An unresolved provider operation must remain
     * reconcilable. Do not claim that the provider
     * failed or refunded money.
     */
    await tx.paymentAttempt.updateMany({
      where: {
        payment: {
          eventRegistration: {
            eventId: event.id,
          },
        },

        status: {
          in: [
            'INITIATED',
            'PROCESSING',
            'UNKNOWN',
          ],
        },

        eventInvalidatedAt: null,
      },

      data: {
        eventInvalidatedAt: now,

        eventInvalidationReason:
          'EVENT_CANCELLED',
      },
    });

    /*
     * Cash selections that have not been recorded
     * as received are not captured revenue.
     */
    await tx.payment.updateMany({
      where: {
        eventRegistration: {
          eventId: event.id,
        },

        status: 'AWAITING_CASH',

        method: 'IN_PERSON',

        confirmedAt: null,
      },

      data: {
        status: 'EXPIRED',
      },
    });

    /*
     * Include historical registration generations.
     *
     * A registration may already have been cancelled
     * or converted to organizer participation while
     * an older financial obligation remains.
     */
    const capturedPayments =
      await tx.payment.findMany({
        where: {
          eventRegistration: {
            eventId: event.id,
          },

          status: {
            in: [
              'CONFIRMED',
              'REFUND_REQUIRED',
            ],
          },
        },

        include: {
          eventRefund: true,

          eventRegistration: true,
        },

        orderBy: {
          id: 'asc',
        },
      });

    for (const payment of capturedPayments) {
      const registration =
        payment.eventRegistration;

      if (
        !registration ||

        payment.membershipApplicationId !== null ||

        payment.eventRegistrationGeneration === null ||

        payment.eventRegistrationGeneration >
          registration.generation ||

        !payment.amount.gt(0) ||

        payment.currency !== 'ILS'
      ) {
        throw new ConflictException({
          code: 'PAYMENT_RECONCILIATION_REQUIRED',

          message:
            'Invalid captured payment evidence prevents safe cancellation.',
        });
      }

      const existingRefund =
        payment.eventRefund;

      if (existingRefund) {
        if (
          existingRefund.registrationId !==
            registration.id ||

          existingRefund.generation !==
            payment.eventRegistrationGeneration ||

          !existingRefund.amount.eq(
            payment.amount,
          ) ||

          existingRefund.currency !==
            payment.currency ||

          existingRefund.method !==
            payment.method
        ) {
          throw new ConflictException({
            code: 'REFUND_RECONCILIATION_REQUIRED',

            message:
              'Existing refund evidence does not match the captured payment.',
          });
        }

        if (
          existingRefund.status === 'COMPLETED'
        ) {
          throw new ConflictException({
            code: 'REFUND_RECONCILIATION_REQUIRED',

            message:
              'Completed refund and payment statuses are inconsistent.',
          });
        }

        /*
         * Reclassify the existing obligation instead
         * of creating a second refund.
         *
         * Preserve operation identity, provider
         * reference, amount and existing evidence.
         */
        await tx.eventRefund.update({
          where: {
            id: existingRefund.id,
          },

          data: {
            reason: 'EVENT_CANCELLED',

            ...(existingRefund.status === 'EXPIRED'
              ? {
                  status: 'REQUIRED' as const,
                }
              : {}),
          },
        });
      } else {
        await tx.eventRefund.create({
          data: {
            paymentId: payment.id,

            registrationId:
              registration.id,

            generation:
              payment.eventRegistrationGeneration,

            reason: 'EVENT_CANCELLED',

            amount: payment.amount,

            currency: payment.currency,

            method: payment.method,

            status: 'REQUIRED',

            requestedAt: now,

            idempotencyKey:
              `event-refund:${payment.id}`,
          },
        });
      }

      if (
        payment.status === 'CONFIRMED'
      ) {
        await tx.payment.update({
          where: {
            id: payment.id,
          },

          data: {
            status: 'REFUND_REQUIRED',
          },
        });
      }

           const cancellationRefund = await tx.eventRefund.findUniqueOrThrow({
        where: { paymentId: payment.id },
      });

      if (
        cancellationRefund.method === 'IN_PERSON' &&
        (
          cancellationRefund.status === 'REQUIRED' ||
          cancellationRefund.status === 'FAILED'
        )
      ) {
        await notifyEventFinancialTransition(tx, {
          kind: 'CASH_REFUND_DUE',
          registrationId: cancellationRefund.registrationId,
          refundId: cancellationRefund.id,
          transitionId: `event-cancelled:${cancellationRefund.id}`,
          occurredAt: now,
        });
      } else if (
        cancellationRefund.method === 'ONLINE' &&
        (
          cancellationRefund.status === 'REQUIRED' ||
          cancellationRefund.status === 'PROCESSING' ||
          cancellationRefund.status === 'FAILED'
        )
      ) {
        await notifyEventFinancialTransition(tx, {
          kind: 'CANCELLATION_REFUND_REQUIRED',
          registrationId: cancellationRefund.registrationId,
          refundId: cancellationRefund.id,
          transitionId: `event-cancelled:${cancellationRefund.id}`,
          occurredAt: now,
        });
      }
    }

    /*
     * Existing voluntary requests no longer control
     * whether the participant retains a seat.
     *
     * Actual refund obligations remain intact.
     */
    await tx.eventWithdrawalRequest.updateMany({
      where: {
        registration: {
          eventId: event.id,
        },

        status: {
          in: [
            'REQUESTED',
            'APPROVED',
          ],
        },
      },

      data: {
        status: 'SUPERSEDED',
      },
    });

    /*
     * Cancel all current active participation.
     * Do not overwrite earlier terminal history.
     */
    const activeRegistrations =
      await tx.eventRegistration.findMany({
        where: {
          eventId: event.id,

          status: {
            in: [
              'CONFIRMED',
              'PENDING_PAYMENT',
            ],
          },
        },

        orderBy: {
          id: 'asc',
        },
      });

    for (const registration of activeRegistrations) {
      const cancelledRegistration =
        await tx.eventRegistration.update({
          where: {
            id: registration.id,
          },

          data: {
            status: 'CANCELLED',

            cancelledAt: now,

            endReason: 'EVENT_CANCELLED',

            paymentStatus:
              registration.amountDue.isZero()
                ? 'NOT_REQUIRED'
                : registration.paymentStatus === 'PAID'
                  ? 'PAID'
                  : 'FAILED',
          },
        });

      await this.lifecycle.appendHistory(
        tx,

        {
          registration:
            cancelledRegistration,

          kind: 'CANCELLED',

          revision: event.revision,

          occurredAt: now,

          actorId,

          reason: 'EVENT_CANCELLED',
        },
      );
    }

const affectedAccountIds = new Set(
  activeRegistrations
    .filter(
      registration =>
        registration.participationType === 'ATTENDEE',
    )
    .map(registration => registration.accountId),
);
    // Include participants with financial obligations from historical generations.
    for (const payment of capturedPayments) {
      if (payment.eventRegistration) {
        affectedAccountIds.add(payment.eventRegistration.accountId);
      }
    }

    await notifyEventTransition(tx, {
      eventId: event.id,
      kind: "EVENT_CANCELLED",
      transitionId: event.id,
      occurredAt: now,
      title: "Event cancelled",
      body: "This event has been cancelled. Previous participation invitations are no longer valid. Open your registration or event management details to review the cancellation and any applicable refund obligations.",
      accountIds: [...affectedAccountIds],
      includeParticipatingAdmins: true,
      includeParticipatingSupervisors: true,
    });

    const outstandingRefunds =
      await tx.eventRefund.count({
        where: {
          registration: {
            eventId: event.id,
          },

          status: {
            in: [
              'REQUIRED',
              'PROCESSING',
              'FAILED',
            ],
          },
        },
      });

    return {
      event: cancelledEvent,

      alreadyCancelled: false,

      cancelledRegistrations:
        activeRegistrations.length,

      outstandingRefunds,
    };
  }
}