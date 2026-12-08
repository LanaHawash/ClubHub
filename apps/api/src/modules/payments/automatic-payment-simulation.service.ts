import {
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  SimulatedPaymentProvider,
} from './providers/simulated-payment.provider';

import {
  PaymentProviderEventsService,
} from './payment-provider-events.service';

@Injectable()
export class AutomaticPaymentSimulationService
  implements OnModuleDestroy
{
  private readonly logger =
    new Logger(
      AutomaticPaymentSimulationService.name,
    );

  private readonly timers =
    new Map<
      string,
      ReturnType<typeof setTimeout>
    >();

  private readonly activeRuns =
    new Set<Promise<void>>();

  private stopping = false;

  constructor(
    private readonly config: ConfigService,

    private readonly prisma: PrismaService,

    private readonly simulatedProvider:
      SimulatedPaymentProvider,

    private readonly providerEventsService:
      PaymentProviderEventsService,
  ) {}

  isEnabled(): boolean {
    return (
      this.config.get<string>('NODE_ENV') ===
        'development' &&

      this.config.get<string>(
        'ENABLE_PAYMENT_SIMULATION',
      ) === 'true' &&

      this.config.get<string>(
        'ENABLE_AUTOMATIC_PAYMENT_SIMULATION',
      ) === 'true'
    );
  }

  schedule(attemptId: string): boolean {
    if (
      this.stopping ||
      !this.isEnabled() ||
      this.timers.has(attemptId)
    ) {
      return false;
    }

    const timer = setTimeout(() => {
      if (this.stopping) {
        this.timers.delete(attemptId);
        return;
      }

      const run = this.complete(attemptId)
        .then(() => undefined)
        .catch((error: unknown) => {
          this.logger.error(
            'Automatic simulated payment confirmation failed.',

            error instanceof Error
              ? error.stack
              : undefined,
          );
        })
        .finally(() => {
          this.timers.delete(attemptId);
          this.activeRuns.delete(run);
        });

      this.activeRuns.add(run);
    }, 2500);

    timer.unref();

    this.timers.set(
      attemptId,
      timer,
    );

    return true;
  }

  async complete(
    attemptId: string,
  ): Promise<boolean> {
    if (!this.isEnabled()) {
      return false;
    }

    const attempt =
      await this.prisma.paymentAttempt.findUnique({
        where: {
          id: attemptId,
        },

        include: {
          payment: true,
        },
      });

    if (
      !attempt ||

      attempt.provider !== 'SIMULATED' ||

      attempt.status !== 'PROCESSING' ||

      attempt.payment.provider !==
        'SIMULATED' ||

      attempt.payment.method !== 'ONLINE' ||

      attempt.payment.status !==
        'PROCESSING' ||

      !attempt.providerAttemptRef
    ) {
      return false;
    }

    const clock =
      await this.prisma.$queryRaw<{ now: Date }[]>`
        SELECT clock_timestamp() AS now
      `;

    const event =
      this.simulatedProvider.createSignedEvent({
        providerAttemptRef:
          attempt.providerAttemptRef,

        outcome: 'SUCCEEDED',

        amount:
          attempt.payment.amount.toFixed(2),

        currency:
          attempt.payment.currency,

        occurredAt:
          clock[0].now,
      });

    await this.providerEventsService
      .processSignedEvent(event);

    return true;
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;

    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }

    this.timers.clear();

   await Promise.allSettled(
  this.activeRuns,
);
  }
}