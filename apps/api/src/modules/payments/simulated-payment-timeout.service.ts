import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../shared/prisma/prisma.service';

import {
  SimulatedPaymentProvider,
} from './providers/simulated-payment.provider';

import {
  PaymentProviderEventsService,
} from './payment-provider-events.service';

@Injectable()
export class SimulatedPaymentTimeoutService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger =
    new Logger(SimulatedPaymentTimeoutService.name);

  private readonly timeoutMs = 120_000;

  private readonly checkIntervalMs = 10_000;

  private timer: ReturnType<typeof setInterval> | null = null;

  private running = false;

  private stopping = false;

  private activeRun: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,

    private readonly config: ConfigService,

    private readonly simulatedProvider:
      SimulatedPaymentProvider,

    private readonly providerEventsService:
      PaymentProviderEventsService,
  ) {}

  onApplicationBootstrap(): void {
    const enabled =
      this.config.get<string>('NODE_ENV') ===
        'development' &&
      this.config.get<string>(
        'ENABLE_PAYMENT_SIMULATION',
      ) === 'true' &&
      this.config.get<string>(
        'ENABLE_AUTOMATIC_PAYMENT_SIMULATION',
      ) === 'true';

    if (!enabled) {
      return;
    }

    this.stopping = false;

    this.timer = setInterval(() => {
      this.startReconciliation();
    }, this.checkIntervalMs);

    this.timer.unref();

    this.logger.log(
      'Simulated payment timeout reconciliation enabled.',
    );

    // Recover unresolved simulated attempts after restart.
    this.startReconciliation();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;

    if (this.timer) {
      clearInterval(this.timer);

      this.timer = null;
    }

    if (this.activeRun) {
      await this.activeRun;
    }
  }

  private startReconciliation(): void {
    if (this.running || this.stopping) {
      return;
    }

    this.running = true;

    this.activeRun = this.reconcileTimedOutAttempts()
      .catch((error: unknown) => {
        this.logger.error(
          'Simulated payment timeout reconciliation failed.',
          error instanceof Error
            ? error.stack
            : undefined,
        );
      })
      .finally(() => {
        this.running = false;

        this.activeRun = null;
      });
  }

 async reconcileTimedOutAttempts(
  applicationId?: string,
  eventRegistrationId?: string,
): Promise<void> {
    const clock =
      await this.prisma.$queryRaw<{ now: Date }[]>`
        SELECT clock_timestamp() AS now
      `;

    const cutoff = new Date(
      clock[0].now.getTime() - this.timeoutMs,
    );

    const attempts =
      await this.prisma.paymentAttempt.findMany({
        where: {
          provider: 'SIMULATED',

          status: {
            in: [
              'INITIATED',
              'PROCESSING',
              'UNKNOWN',
            ],
          },

          initiatedAt: {
            lte: cutoff,
          },

          providerAttemptRef: {
            not: null,
          },

          payment: {
      method: 'ONLINE',

      provider: 'SIMULATED',

      status: 'PROCESSING',

      OR: [
        ...(!eventRegistrationId
          ? [
              {
                membershipApplication: {
                  is: {
                    status:
                      'PAYMENT_PROCESSING' as const,

                    ...(applicationId
                      ? { id: applicationId }
                      : {}),
                  },
                },
              },
        ]
      : []),

    ...(!applicationId
      ? [
          {
            membershipApplicationId: null,

            eventRegistrationId:
              eventRegistrationId
                ? eventRegistrationId
                : { not: null },
          },
        ]
      : []),
  ],
},
        },

        select: {
          id: true,
        },

       orderBy: [
  {
    initiatedAt: 'asc',
  },

  {
    id: 'asc',
  },
],

        take: 100,
      });

    for (const candidate of attempts) {
      if (this.stopping) {
        break;
      }

      try {
        await this.resolveTimedOutAttempt(
          candidate.id,
        );
      } catch (error) {
        this.logger.error(
          `Unable to reconcile simulated attempt ${candidate.id}.`,
          error instanceof Error
            ? error.stack
            : undefined,
        );
      }
    }
  }

  private async resolveTimedOutAttempt(
    attemptId: string,
  ): Promise<void> {
    const attempt =
      await this.prisma.paymentAttempt.findUnique({
        where: {
          id: attemptId,
        },

       include: {
          payment: {
            include: {
              membershipApplication: true,

              eventRegistration: true,
            },
          },
        },
      });

   if (
  !attempt ||

  attempt.provider !== 'SIMULATED' ||

  !attempt.providerAttemptRef ||

  ![
    'INITIATED',
    'PROCESSING',
    'UNKNOWN',
  ].includes(attempt.status) ||

  attempt.payment.method !== 'ONLINE' ||

  attempt.payment.provider !== 'SIMULATED' ||

  attempt.payment.status !== 'PROCESSING'
      ) {
        return;
      }

      const membershipTarget =
        attempt.payment.membershipApplicationId !== null &&

        attempt.payment.eventRegistrationId === null &&

        attempt.payment.membershipApplication?.status ===
          'PAYMENT_PROCESSING';

      const eventTarget =
        attempt.payment.membershipApplicationId === null &&

        attempt.payment.eventRegistrationId !== null &&

        attempt.payment.eventRegistration !== null;

      if (
        !membershipTarget &&
        !eventTarget
      ) {
        return;
      }

    const clock =
      await this.prisma.$queryRaw<{ now: Date }[]>`
        SELECT clock_timestamp() AS now
      `;

    const now = clock[0].now;

    if (
      now.getTime() -
        attempt.initiatedAt.getTime() <
      this.timeoutMs
    ) {
      return;
    }

    /*
     * This is a simulated provider only.
     * No real money has moved.
     *
     * Generate a definitive simulated failure
     * through the existing signed-event workflow.
     */
    const event =
      this.simulatedProvider.createSignedEvent({
        providerAttemptRef:
          attempt.providerAttemptRef,

        outcome: 'FAILED',

        amount:
          attempt.payment.amount.toFixed(2),

        currency:
          attempt.payment.currency,

        occurredAt: now,

        failureCode:
          'SIMULATED_PAYMENT_TIMEOUT',
      });

    await this.providerEventsService.processSignedEvent(
      event,
    );

    this.logger.log(
      `Processed timeout for simulated attempt ${attempt.id}.`,
    );
  }
}