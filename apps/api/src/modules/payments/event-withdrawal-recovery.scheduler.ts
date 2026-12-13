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

import {
  AutomaticRefundSimulationService,
} from './automatic-refund-simulation.service';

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

    private readonly automaticRefundSimulation:
      AutomaticRefundSimulationService,
  ) {}

  onApplicationBootstrap(): void {
    /*
     * Integration tests invoke services directly.
     * Disable nondeterministic background activity.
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

    if (this.stopping) {
      return;
    }

    try {
      const completed =
        await this.automaticRefundSimulation
          .completeProcessingRefunds(100);

      if (completed > 0) {
        this.logger.log(
          `Automatically completed ${completed} simulated online refund(s).`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Automatic online refund simulation failed.',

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