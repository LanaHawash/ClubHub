import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { ReminderExecutionService } from './reminder-execution.service';

import type {
  ReminderProducer,
} from '../../shared/notifications/reminder-producer';

export const REMINDER_PRODUCERS = Symbol('REMINDER_PRODUCERS');

@Injectable()
export class ReminderScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(
    ReminderScheduler.name,
  );

  private readonly intervalMs = 60_000;

  private timer: NodeJS.Timeout | null = null;

  private activeRun: Promise<void> | null = null;

  private stopping = false;

  constructor(
    private readonly config: ConfigService,
    private readonly execution: ReminderExecutionService,
    @Inject(REMINDER_PRODUCERS)
    private readonly producers: readonly ReminderProducer[] = [],
  ) {}

  onApplicationBootstrap(): void {
    if (
      this.config.get<string>('NODE_ENV') === 'test' ||
      this.producers.length === 0 ||
      this.timer !== null ||
      this.stopping
    ) {
      return;
    }

    this.timer = setInterval(() => {
      this.startRun();
    }, this.intervalMs);

    this.timer.unref();

    this.startRun();
  }

  private startRun(): void {
    if (this.stopping || this.activeRun !== null) {
      return;
    }

    this.activeRun = this.execution
      .run(this.producers)
      .catch((error: unknown) => {
        this.logger.error(
          'Automatic reminder execution failed.',
          error instanceof Error
            ? error.stack
            : String(error),
        );
      })
      .finally(() => {
        this.activeRun = null;
      });
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;

    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }

    if (this.activeRun !== null) {
      await this.activeRun;
    }
  }
}