import {
  Injectable,
  Logger,
} from '@nestjs/common';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  getOrCreateReminderActivation,
} from '../../shared/notifications/reminder-activation';

import type {
  ReminderProducer,
} from '../../shared/notifications/reminder-producer';

@Injectable()
export class ReminderExecutionService {
  private readonly logger =
    new Logger(ReminderExecutionService.name);

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async run(
    producers: readonly ReminderProducer[],
  ): Promise<void> {
    if (producers.length === 0) {
      return;
    }

    const activationWatermark =
      await this.prisma.$transaction(
        async (tx) =>
          getOrCreateReminderActivation(tx),
      );

    for (const producer of producers) {
      try {
        if (producer.processBatches) {
          const [clock] =
            await this.prisma.$queryRaw<
              Array<{ now: Date }>
            >`
              SELECT clock_timestamp() AS "now"
            `;

          await producer.processBatches(
            this.prisma,
            {
              now: clock.now,
              activationWatermark,
            },
          );

          continue;
        }

        await this.prisma.$transaction(
          async (tx) => {
            const [clock] =
              await tx.$queryRaw<
                Array<{ now: Date }>
              >`
                SELECT clock_timestamp() AS "now"
              `;

            await producer.process(tx, {
              now: clock.now,
              activationWatermark,
            });
          },
        );
      } catch (error) {
        this.logger.error(
          `Reminder producer "${producer.name}" failed.`,
          error instanceof Error
            ? error.stack
            : String(error),
        );
      }
    }
  }
}