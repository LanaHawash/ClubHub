import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import {
  ConfigService,
} from '@nestjs/config';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  SimulatedPaymentProvider,
} from './providers/simulated-payment.provider';

import {
  EventRefundProviderEventsService,
} from './event-refund-provider-events.service';

import type {
  ProviderRefundOutcome,
} from './providers/payment-provider.interface';

@Injectable()
export class EventRefundSimulationService {
  constructor(
    private readonly prisma:
      PrismaService,

    private readonly config:
      ConfigService,

    private readonly provider:
      SimulatedPaymentProvider,

    private readonly refundEvents:
      EventRefundProviderEventsService,
  ) {}

  async simulateOutcome(
    administratorAccountId: string,

    refundId: string,

    outcome: ProviderRefundOutcome,
  ) {
    const environment =
      this.config.get<string>('NODE_ENV');

    const enabled =
      this.config.get<string>(
        'ENABLE_PAYMENT_SIMULATION',
      ) === 'true';

    if (
      !enabled ||

      (
        environment !== 'development' &&
        environment !== 'test'
      )
    ) {
      throw new NotFoundException(
        'Refund simulation is unavailable.',
      );
    }

    const account =
      await this.prisma.account.findUnique({
        where: {
          id:
            administratorAccountId,
        },

        select: {
          role: true,

          status: true,
        },
      });

    if (
      !account ||

      account.role !== 'DEANSHIP' ||

      account.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'Only active Deanship accounts can control refund simulations.',
      );
    }

    if (
      outcome !== 'SUCCEEDED' &&

      outcome !== 'FAILED' &&

      outcome !== 'UNKNOWN'
    ) {
      throw new BadRequestException(
        'Invalid simulated refund outcome.',
      );
    }

    const refund =
      await this.prisma.eventRefund.findUnique({
        where: {
          id: refundId,
        },

        include: {
          payment: true,
        },
      });

    if (!refund) {
      throw new NotFoundException(
        'Event refund not found.',
      );
    }

    if (
      refund.method !== 'ONLINE' ||

      refund.payment.method !== 'ONLINE' ||

      refund.payment.provider !== 'SIMULATED' ||

      refund.payment.membershipApplicationId !==
        null ||

      refund.payment.eventRegistrationId !==
        refund.registrationId ||

      refund.payment.eventRegistrationGeneration !==
        refund.generation
    ) {
      throw new ConflictException(
        'Only simulated event refunds are supported.',
      );
    }

    if (
      refund.status !== 'PROCESSING'
    ) {
      throw new ConflictException(
        'This refund is not actively processing.',
      );
    }

   if (
  !refund.providerRefundRef ||

  !refund.currentOperationId
) {
  throw new ConflictException(
    'The refund has no active provider operation.',
  );
}

    if (
      !refund.amount.eq(
        refund.payment.amount,
      ) ||

      refund.currency !==
        refund.payment.currency ||

      !refund.amount.gt(0)
    ) {
      throw new ConflictException(
        'Refund evidence does not match the original payment.',
      );
    }

    const clock =
      await this.prisma.$queryRaw<
        { now: Date }[]
      >`
        SELECT clock_timestamp() AS now
      `;

   const signedEvent =
  this.provider.createSignedRefundEvent({
    providerRefundRef:
      refund.providerRefundRef,

    operationId:
      refund.currentOperationId,

    outcome,

        amount:
          refund.amount.toFixed(2),

        currency:
          refund.currency,

        occurredAt:
          clock[0].now,

        failureCode:
          outcome === 'FAILED'
            ? 'SIMULATED_REFUND_FAILURE'
            : undefined,
      });

    /*
     * All simulated outcomes must pass through
     * the normal signed provider callback workflow.
     *
     * This service never directly settles refunds.
     */
    return this.refundEvents.processSignedEvent(
      signedEvent,
    );
  }
}