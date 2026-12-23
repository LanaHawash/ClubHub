import type {
  Prisma,
} from '../../generated/prisma/client';

import type {
  PrismaService,
} from '../prisma/prisma.service';

export interface ReminderExecutionContext {
  now: Date;
  activationWatermark: Date;
}

export interface ReminderProducer {
  readonly name: string;

  process(
    tx: Prisma.TransactionClient,
    context: ReminderExecutionContext,
  ): Promise<void>;

  processBatches?(
    prisma: PrismaService,
    context: ReminderExecutionContext,
  ): Promise<void>;
}