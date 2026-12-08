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
  EventOnlineRefundsService,
} from './event-online-refunds.service';

import {
  EventWithdrawalExpirationService,
} from './event-withdrawal-expiration.service';

@Injectable()
export class EventWithdrawalRecoveryScheduler
  implements
    OnApplicationBootstrap,
    OnModuleDestroy
{
  private readonly logger =
    new Logger(
      EventWithdrawalRecoveryScheduler.name,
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
      EventWithdrawalExpirationService,

    private readonly onlineRefunds:
      EventOnlineRefundsService,

    private readonly config:
      ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    /*
     * Tests explicitly invoke recovery and expiration
     * to avoid nondeterministic background activity.
     */
    if (
      this.config.get<string>('NODE_ENV') ===
      'test'
    ) {
      return;
    }

    this.stopping = false;

    this.timer = setInterval(
      () => this.startRun(),

      this.intervalMs,
    );

    this.timer.unref();

    this.startRun();
  }

  private async run(): Promise<void> {
    try {
      await this.expiration
        .expireDueWithdrawals(100);
    } catch (error) {
      this.logger.error(
        'Withdrawal expiration failed.',

        error instanceof Error
          ? error.stack
          : undefined,
      );
    }

    if (this.stopping) {
      return;
    }

    try {
      await this.onlineRefunds
        .recoverApprovedRefunds(100);
    } catch (error) {
      this.logger.error(
        'Online refund recovery failed.',

        error instanceof Error
          ? error.stack
          : undefined,
      );
    }
  }

  private startRun(): void {
    if (
      this.stopping ||
      this.activeRun
    ) {
      return;
    }

    this.activeRun =
      this.run()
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
