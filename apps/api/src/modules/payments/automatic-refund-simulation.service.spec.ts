import { jest } from '@jest/globals';

import { ConfigService } from '@nestjs/config';

import {
  Prisma,
} from '../../generated/prisma/client';

import type {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  AutomaticRefundSimulationService,
} from './automatic-refund-simulation.service';

import {
  SimulatedPaymentProvider,
} from './providers/simulated-payment.provider';

import type {
  EventRefundProviderEventsService,
} from './event-refund-provider-events.service';

describe('Automatic online refund simulation', () => {
  const occurredAt =
    new Date('2026-12-12T10:00:00.000Z');

 const operationId =
  'internal-refund-initiation:550e8400-e29b-41d4-a716-446655440000';
 function setup(
  configuration: Record<string, string | undefined> = {},
) {
    const config = new ConfigService({
      NODE_ENV: 'development',

      ENABLE_PAYMENT_SIMULATION: 'true',

      ENABLE_AUTOMATIC_REFUND_SIMULATION:
        'true',

      SIMULATED_PAYMENT_WEBHOOK_SECRET:
        'test-only-payment-secret-at-least-32-characters',

      ...configuration,
    });

    const refund = {
      id: 'refund-1',

      registrationId: 'registration-1',

      generation: 2,

      status: 'PROCESSING',

      method: 'ONLINE',

      lastErrorSafe: null as string | null,

      providerRefundRef:
        'sim-refund-1',

      currentOperationId:
        operationId,

      amount: new Prisma.Decimal('20.00'),

      currency: 'ILS',

      payment: {
        method: 'ONLINE',

        provider: 'SIMULATED',

        status: 'CONFIRMED',

        membershipApplicationId: null,

        eventRegistrationId:
          'registration-1',

        eventRegistrationGeneration: 2,

        amount: new Prisma.Decimal('20.00'),

        currency: 'ILS',
      },
    };

    const findUnique = jest.fn<
      () => Promise<typeof refund | null>
    >().mockResolvedValue(refund);

    const findMany = jest.fn<
      () => Promise<Array<{
        id: string;
        currentOperationId: string;
      }>>
    >().mockResolvedValue([
      {
        id: refund.id,
        currentOperationId: operationId,
      },
    ]);

    const queryRaw = jest.fn<
      () => Promise<Array<{ now: Date }>>
    >().mockResolvedValue([
      {
        now: occurredAt,
      },
    ]);

    const prisma = {
      eventRefund: {
        findUnique,
        findMany,
      },

      $queryRaw: queryRaw,
    } as unknown as PrismaService;

    const provider =
      new SimulatedPaymentProvider(config);

    const processSignedEvent = jest.fn<
      (...args: unknown[]) => Promise<{
        eventStatus: string;
        refundStatus: string;
      }>
    >().mockResolvedValue({
      eventStatus: 'APPLIED',
      refundStatus: 'COMPLETED',
    });

    const refundEvents = {
      processSignedEvent,
    } as unknown as EventRefundProviderEventsService;

    const service =
      new AutomaticRefundSimulationService(
        config,
        prisma,
        provider,
        refundEvents,
      );

    return {
      service,
      refund,
      provider,
      findUnique,
      findMany,
      queryRaw,
      processSignedEvent,
    };
  }

  it.each([
    {
      NODE_ENV: 'production',
    },

    {
      NODE_ENV: 'test',
    },

    {
      ENABLE_PAYMENT_SIMULATION: 'false',
    },

    {
      ENABLE_AUTOMATIC_REFUND_SIMULATION:
        'false',
    },
  ])(
    'disables automatic settlement for %j',

    async configuration => {
      const context = setup(configuration);

      expect(
        context.service.isEnabled(),
      ).toBe(false);

      expect(
        await context.service.completeProcessingRefunds(),
      ).toBe(0);

      expect(
        await context.service.complete(
          'refund-1',
          operationId,
        ),
      ).toBe(false);

      expect(
        context.findMany,
      ).not.toHaveBeenCalled();

      expect(
        context.findUnique,
      ).not.toHaveBeenCalled();

      expect(
        context.processSignedEvent,
      ).not.toHaveBeenCalled();
    },
  );

  it('settles a valid simulated online refund through the signed callback', async () => {
    const context = setup();

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(true);

    expect(
      context.processSignedEvent,
    ).toHaveBeenCalledTimes(1);

    const [signed, options] =
      context.processSignedEvent.mock.calls[0];

    const verified =
      context.provider.verifyRefundEvent(
        signed as Parameters<
          SimulatedPaymentProvider['verifyRefundEvent']
        >[0],
      );

    expect(verified).toMatchObject({
      operationId,

      outcome: 'SUCCEEDED',

      amount: '20.00',

      currency: 'ILS',

      occurredAt,
    });

    expect(options).toEqual({
      automaticSimulation: true,
    });
  });

  it('does not settle cash refunds', async () => {
    const context = setup();

    context.refund.method = 'IN_PERSON';

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(false);

    expect(
      context.processSignedEvent,
    ).not.toHaveBeenCalled();
  });

  it.each([
    'COMPLETED',
    'FAILED',
    'REQUIRED',
    'EXPIRED',
  ])(
    'does not automatically settle a refund in state %s',

    async status => {
      const context = setup();

      context.refund.status = status;

      expect(
        await context.service.complete(
          'refund-1',
          operationId,
        ),
      ).toBe(false);

      expect(
        context.processSignedEvent,
      ).not.toHaveBeenCalled();
    },
  );

  it('does not settle a refund with an unknown outcome', async () => {
    const context = setup();

    context.refund.lastErrorSafe =
      'Provider refund outcome remains unknown.';

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(false);

    expect(
      context.processSignedEvent,
    ).not.toHaveBeenCalled();
  });

  it('rejects obsolete provider operation identity', async () => {
    const context = setup();

    expect(
      await context.service.complete(
        'refund-1',
        'obsolete-operation',
      ),
    ).toBe(false);

    expect(
      context.processSignedEvent,
    ).not.toHaveBeenCalled();
  });

  it('rejects a refund amount that differs from the original payment', async () => {
    const context = setup();

    context.refund.amount =
      new Prisma.Decimal('1.00');

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(false);

    expect(
      context.processSignedEvent,
    ).not.toHaveBeenCalled();
  });

  it('rejects an incorrect registration generation', async () => {
    const context = setup();

    context.refund.payment
      .eventRegistrationGeneration = 3;

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(false);

    expect(
      context.processSignedEvent,
    ).not.toHaveBeenCalled();
  });

  it('does not report an ignored callback as completed settlement', async () => {
    const context = setup();

    context.processSignedEvent
      .mockResolvedValue({
        eventStatus: 'IGNORED',

        refundStatus: 'PROCESSING',
      });

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(false);
  });

  it('does not settle an already completed refund again', async () => {
    const context = setup();

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(true);

    context.refund.status = 'COMPLETED';

    expect(
      await context.service.complete(
        'refund-1',
        operationId,
      ),
    ).toBe(false);

    expect(
      context.processSignedEvent,
    ).toHaveBeenCalledTimes(1);
  });

  it('processes eligible refunds through the recovery batch', async () => {
    const context = setup();

    expect(
      await context.service.completeProcessingRefunds(),
    ).toBe(1);

    expect(
      context.processSignedEvent,
    ).toHaveBeenCalledTimes(1);
  });
});