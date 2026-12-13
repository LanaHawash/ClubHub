import {
  Injectable,
  Logger,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  SimulatedPaymentProvider,
} from './providers/simulated-payment.provider';

import {
  EventRefundProviderEventsService,
} from './event-refund-provider-events.service';

@Injectable()
export class AutomaticRefundSimulationService {
  private readonly logger =
    new Logger(
      AutomaticRefundSimulationService.name,
    );

  private cursor: string | null = null;

  private running = false;

  constructor(
    private readonly config: ConfigService,

    private readonly prisma: PrismaService,

    private readonly simulatedProvider:
      SimulatedPaymentProvider,

    private readonly refundEvents:
      EventRefundProviderEventsService,
  ) {}

  isEnabled(): boolean {
    return (
      this.config.get<string>('NODE_ENV') ===
        'development' &&

      this.config.get<string>(
        'ENABLE_PAYMENT_SIMULATION',
      ) === 'true' &&

      this.config.get<string>(
        'ENABLE_AUTOMATIC_REFUND_SIMULATION',
      ) === 'true' &&

      this.simulatedProvider.name ===
        'SIMULATED'
    );
  }

  async completeProcessingRefunds(
    batchSize = 100,
  ): Promise<number> {
    if (
      !this.isEnabled() ||
      this.running
    ) {
      return 0;
    }

    this.running = true;

    try {
      const limit = Math.max(
        1,
        Math.min(batchSize, 100),
      );

      const candidates =
        await this.prisma.eventRefund.findMany({
          where: {
            method: 'ONLINE',

            status: 'PROCESSING',

            providerRefundRef: {
              not: null,
            },

            currentOperationId: {
              not: null,
            },

            lastErrorSafe: null,

            ...(this.cursor
              ? {
                  id: {
                    gt: this.cursor,
                  },
                }
              : {}),

            payment: {
              method: 'ONLINE',

              provider: 'SIMULATED',

              membershipApplicationId: null,

              status: {
                in: [
                  'CONFIRMED',
                  'REFUND_REQUIRED',
                ],
              },
            },
          },

          select: {
            id: true,

            currentOperationId: true,
          },

          orderBy: {
            id: 'asc',
          },

          take: limit,
        });

      if (candidates.length === 0) {
        this.cursor = null;

        return 0;
      }

      this.cursor =
        candidates[candidates.length - 1].id;

      let completed = 0;

      for (const candidate of candidates) {
        if (!this.isEnabled()) {
          break;
        }

        try {
          const applied = await this.complete(
            candidate.id,

            candidate.currentOperationId,
          );

          if (applied) {
            completed++;
          }
        } catch (error: unknown) {
          this.logger.error(
            `Automatic simulated refund settlement failed for ${candidate.id}.`,

            error instanceof Error
              ? error.stack
              : undefined,
          );
        }
      }

      return completed;
    } finally {
      this.running = false;
    }
  }

  async complete(
    refundId: string,

    expectedOperationId: string | null,
  ): Promise<boolean> {
    if (
      !this.isEnabled() ||
      !expectedOperationId
    ) {
      return false;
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

    if (
      !refund ||

      refund.status !== 'PROCESSING' ||

      refund.method !== 'ONLINE' ||

      refund.lastErrorSafe !== null ||

      !refund.providerRefundRef ||

      refund.currentOperationId !==
        expectedOperationId ||

      refund.payment.method !== 'ONLINE' ||

      refund.payment.provider !== 'SIMULATED' ||

      refund.payment.membershipApplicationId !==
        null ||

      refund.payment.eventRegistrationId !==
        refund.registrationId ||

      refund.payment.eventRegistrationGeneration !==
        refund.generation ||

      (
        refund.payment.status !== 'CONFIRMED' &&

        refund.payment.status !== 'REFUND_REQUIRED'
      ) ||

      !refund.amount.gt(0) ||

      !refund.amount.eq(
        refund.payment.amount,
      ) ||

      refund.currency !==
        refund.payment.currency
    ) {
      return false;
    }

    const clock =
      await this.prisma.$queryRaw<
        { now: Date }[]
      >`
        SELECT clock_timestamp() AS now
      `;

    if (!this.isEnabled()) {
      return false;
    }

    const signedEvent =
      this.simulatedProvider.createSignedRefundEvent({
        providerRefundRef:
          refund.providerRefundRef,

        operationId:
          expectedOperationId,

        outcome: 'SUCCEEDED',

        amount:
          refund.amount.toFixed(2),

        currency:
          refund.currency,

        occurredAt:
          clock[0].now,
      });

    const result =
  await this.refundEvents.processSignedEvent(
    signedEvent,

    {
      automaticSimulation: true,
    },
  );

    return (
      result.eventStatus === 'APPLIED' &&

      result.refundStatus === 'COMPLETED'
    );
  }
}