import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  lockEventWithClubs,
} from '../../shared/events/event-lock';

import {
  EventOrganizerParticipationService,
} from './event-organizer-participation.service';

@Injectable()
export class EventOrganizerReconcilerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger =
    new Logger(
      EventOrganizerReconcilerService.name,
    );

  private timer?: ReturnType<typeof setInterval>;

  private running = false;

  private stopping = false;

  private activeRun?: Promise<void>;
  private readonly batchSize = 25;

private cursor?: {
  id: string;

  startsAt: Date;
};

  constructor(
    private readonly prisma: PrismaService,

    private readonly organizerParticipation:
      EventOrganizerParticipationService,
  ) {}

  onModuleInit(): void {

    if (process.env.NODE_ENV === 'test') {
  return;
}
    this.stopping = false;

    void this.reconcile();

    this.timer = setInterval(
      () => void this.reconcile(),

      5_000,
    );

    this.timer.unref?.();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;

    if (this.timer) {
      clearInterval(this.timer);

      this.timer = undefined;
    }

    await this.activeRun;
  }

  async reconcile(): Promise<void> {
    if (this.running || this.stopping) {
      return;
    }

    this.running = true;

    this.activeRun =
      this.reconcileUpcomingEvents();

    try {
      await this.activeRun;
    } finally {
      this.running = false;

      this.activeRun = undefined;
    }
  }

async reconcileEvent(eventId: string) {
  return this.prisma.$transaction(
    async tx => {
      await lockEventWithClubs(
        tx,

        eventId,
      );

      return this.organizerParticipation
        .synchronizeOrganizers(
          tx,

          eventId,
        );
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.ReadCommitted,
    },
  );
}

 private async reconcileUpcomingEvents(): Promise<void> {
  try {
    const events =
      await this.prisma.$queryRaw<
        {
          id: string;

          startsAt: Date;
        }[]
      >`
        SELECT "id", "startsAt"
        FROM "Event"
        WHERE "status" = 'PUBLISHED'
          AND "legacyHistorical" = false
          AND "cancelledAt" IS NULL
          AND "startsAt" > clock_timestamp()

          ${
            this.cursor
              ? Prisma.sql`
                  AND ("startsAt", "id") >
                  (
                    ${this.cursor.startsAt}::timestamptz,

                    ${this.cursor.id}::uuid
                  )
                `
              : Prisma.empty
          }

        ORDER BY "startsAt" ASC, "id" ASC

        LIMIT ${this.batchSize}
      `;

    for (const event of events) {
      if (this.stopping) {
        return;
      }

      try {
        await this.reconcileEvent(event.id);
      } catch (error) {
        this.logger.error(
          `Organizer reconciliation failed for event ${event.id}.`,

          error instanceof Error
            ? error.stack
            : String(error),
        );
      }

      this.cursor = {
        id: event.id,

        startsAt: event.startsAt,
      };
    }

    /*
     * Once the current scan finishes,
     * restart from the earliest upcoming event.
     */
    if (events.length < this.batchSize) {
      this.cursor = undefined;
    }
  } catch (error) {
    this.logger.error(
      'Unable to reconcile upcoming event organizers.',

      error instanceof Error
        ? error.stack
        : String(error),
    );
  }
}
}