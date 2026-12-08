import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import {
  ConfigService,
} from '@nestjs/config';

import {
  EventPaymentExpirationService,
} from './event-payment-expiration.service';

@Injectable()
export class EventPaymentExpirationScheduler
  implements
    OnApplicationBootstrap,
    OnModuleDestroy
{
  private readonly logger =
    new Logger(
      EventPaymentExpirationScheduler.name,
    );

  private readonly intervalMs = 10_000;

  private timer:
    ReturnType<typeof setInterval> | null =
      null;

  private activeRun:
    Promise<void> | null = null;

  private stopping = false;

  constructor(
    private readonly expiration:
      EventPaymentExpirationService,

    private readonly config:
      ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    /*
     * Integration tests invoke expiration directly
     * to avoid nondeterministic background activity.
     */
    if (
      this.config.get<string>('NODE_ENV') ===
      'test'
    ) {
      return;
    }

    this.stopping = false;

    this.timer = setInterval(() => {
      this.startRun();
    }, this.intervalMs);

    this.timer.unref();

    this.startRun();
  }

  private startRun(): void {
    if (
      this.stopping ||
      this.activeRun
    ) {
      return;
    }

    this.activeRun =
      this.expiration
        .expireDueRegistrations(100)
        .then(() => undefined)
        .catch((error: unknown) => {
          this.logger.error(
            'Event payment expiration failed.',

            error instanceof Error
              ? error.stack
              : undefined,
          );
        })
        .finally(() => {
          this.activeRun = null;
        });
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
}
