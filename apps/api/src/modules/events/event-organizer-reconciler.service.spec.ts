import {
  EventOrganizerReconcilerService,
} from './event-organizer-reconciler.service';

import type {
  EventOrganizerParticipationService,
} from './event-organizer-participation.service';

import type {
  PrismaService,
} from '../../shared/prisma/prisma.service';

describe('EventOrganizerReconcilerService', () => {
  function setup() {
    const queryRaw = jest.fn();

    const prisma = {
      $queryRaw: queryRaw,
    } as unknown as PrismaService;

    const organizerParticipation =
      {} as EventOrganizerParticipationService;

    const service =
      new EventOrganizerReconcilerService(
        prisma,

        organizerParticipation,
      );

    const reconcileEvent =
      jest.spyOn(
        service,

        'reconcileEvent',
      ).mockResolvedValue({
        synchronized: true,

        effectiveOrganizerCount: 0,

        revokedCount: 0,
      });

    return {
      service,

      queryRaw,

      reconcileEvent,
    };
  }

  function makeEvents(
    count: number,

    offset = 0,
  ) {
    return Array.from(
      { length: count },

      (_, index) => ({
        id:
          `00000000-0000-4000-8000-${String(
            offset + index + 1,
          ).padStart(12, '0')}`,

        startsAt:
          new Date(
            Date.UTC(2030, 0, 1) +
              (offset + index) * 60_000,
          ),
      }),
    );
  }


  it('keeps automatic reconciliation off in test mode and allows an explicit scan', async () => {
    const f = setup();
    const env = jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'test' });
    jest.useFakeTimers();

    try {
      const [event] = makeEvents(1);
      f.queryRaw.mockResolvedValueOnce([event]);

      f.service.onModuleInit();

      expect(f.queryRaw).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);

      await f.service.reconcile();

      expect(f.queryRaw).toHaveBeenCalledTimes(1);
      expect(f.reconcileEvent).toHaveBeenCalledWith(event.id);
    } finally {
      await f.service.onModuleDestroy();
      jest.useRealTimers();
      env.restore();
    }
  });

  it.each(['development', 'production'])('starts automatic reconciliation in %s and clears its interval on shutdown', async mode => {
    const f = setup();
    const env = jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: mode });
    jest.useFakeTimers();

    try {
      f.queryRaw.mockResolvedValue([]);

      f.service.onModuleInit();

      expect(f.queryRaw).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(1);

      await jest.advanceTimersByTimeAsync(5_000);

      expect(f.queryRaw).toHaveBeenCalledTimes(2);

      await f.service.onModuleDestroy();
      await jest.advanceTimersByTimeAsync(5_000);

      expect(f.queryRaw).toHaveBeenCalledTimes(2);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      await f.service.onModuleDestroy();
      jest.useRealTimers();
      env.restore();
    }
  });

  it('processes events from a bounded batch', async () => {
    const f = setup();

    const events = makeEvents(25);

    f.queryRaw.mockResolvedValueOnce(events);

    await f.service.reconcile();

    expect(
      f.reconcileEvent,
    ).toHaveBeenCalledTimes(25);

    expect(
      f.queryRaw.mock.calls[0],
    ).toContain(25);
  });

  it('advances the cursor across scheduler cycles', async () => {
    const f = setup();

    const firstBatch = makeEvents(25);

    const secondBatch = makeEvents(10, 25);

    f.queryRaw
      .mockResolvedValueOnce(firstBatch)
      .mockResolvedValueOnce(secondBatch);

    await f.service.reconcile();

    await f.service.reconcile();

    expect(
      f.reconcileEvent,
    ).toHaveBeenCalledTimes(35);

    expect(
      f.reconcileEvent,
    ).toHaveBeenLastCalledWith(
      secondBatch[9].id,
    );

    expect(
      f.queryRaw.mock.calls[1][1].values,
    ).toEqual([
      firstBatch[24].startsAt,

      firstBatch[24].id,
    ]);
  });

  it('restarts the scan after reaching the final batch', async () => {
    const f = setup();

    const firstBatch = makeEvents(25);

    const finalBatch = makeEvents(5, 25);

    f.queryRaw
      .mockResolvedValueOnce(firstBatch)
      .mockResolvedValueOnce(finalBatch)
      .mockResolvedValueOnce(firstBatch);

    await f.service.reconcile();

    await f.service.reconcile();

    await f.service.reconcile();

    expect(
      f.reconcileEvent,
    ).toHaveBeenCalledTimes(55);

    expect(
      f.queryRaw.mock.calls[2][1].values,
    ).toEqual([]);
  });

  it('continues processing after an individual event fails', async () => {
    const f = setup();

    const events = makeEvents(3);

    f.queryRaw.mockResolvedValueOnce(events);

    f.reconcileEvent.mockRejectedValueOnce(
      new Error('Simulated reconciliation failure'),
    );

    await f.service.reconcile();

    expect(
      f.reconcileEvent,
    ).toHaveBeenCalledTimes(3);

    expect(
      f.reconcileEvent,
    ).toHaveBeenLastCalledWith(
      events[2].id,
    );
  });

  it('recovers after a failed batch query', async () => {
    const f = setup();

    const events = makeEvents(2);

    f.queryRaw
      .mockRejectedValueOnce(
        new Error('Simulated database failure'),
      )
      .mockResolvedValueOnce(events);

    await f.service.reconcile();

    await f.service.reconcile();

    expect(
      f.reconcileEvent,
    ).toHaveBeenCalledTimes(2);
  });

  it('prevents overlapping reconciliation runs', async () => {
    const f = setup();

    let release!: (
      events: ReturnType<typeof makeEvents>,
    ) => void;

    f.queryRaw.mockReturnValueOnce(
      new Promise(resolve => {
        release = resolve;
      }),
    );

    const first = f.service.reconcile();

    await f.service.reconcile();

    expect(
      f.queryRaw,
    ).toHaveBeenCalledTimes(1);

    release([]);

    await first;
  });

  it('does not start reconciliation after shutdown', async () => {
    const f = setup();

    await f.service.onModuleDestroy();

    await f.service.reconcile();

    expect(
      f.queryRaw,
    ).not.toHaveBeenCalled();
  });
});