import {
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
  Logger,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  AccountRole,
} from '../../generated/prisma/client';

import {
  JwtAuthGuard,
} from '../auth/jwt-auth.guard';

import type {
  AuthenticatedRequest,
} from '../auth/jwt-auth.guard';

import {
  RolesGuard,
} from '../auth/roles.guard';

import {
  Roles,
} from '../auth/roles.decorator';

import {
  OnlinePaymentsService,
} from './online-payments.service';

import {
  SimulatedPaymentProvider,
} from './providers/simulated-payment.provider';

import {
  PaymentProviderEventsService,
} from './payment-provider-events.service';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

@Controller()
export class OnlinePaymentsController {
  private readonly logger =
    new Logger(OnlinePaymentsController.name);

  constructor(
    private readonly onlinePaymentsService:
      OnlinePaymentsService,

    private readonly config: ConfigService,

    private readonly prisma: PrismaService,

    private readonly simulatedProvider:
      SimulatedPaymentProvider,

    private readonly providerEventsService:
      PaymentProviderEventsService,
  ) {}

  @Post(
    'membership-applications/:id/payments/online',
  )
  @UseGuards(
    JwtAuthGuard,
    RolesGuard,
  )
  @Roles(AccountRole.STUDENT)
  async initiateOnlinePayment(
    @Param('id', ParseUUIDPipe)
    applicationId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    const result =
      await this.onlinePaymentsService.initiateOnlinePayment(
        request.user.id,
        applicationId,
      );

    const automaticSimulationEnabled =
      this.config.get<string>('NODE_ENV') ===
        'development' &&
      this.config.get<string>(
        'ENABLE_PAYMENT_SIMULATION',
      ) === 'true' &&
      this.config.get<string>(
        'ENABLE_AUTOMATIC_PAYMENT_SIMULATION',
      ) === 'true';

    if (
      automaticSimulationEnabled &&
      result.payment.provider === 'SIMULATED' &&
      !result.existingAttempt
    ) {
      const timer = setTimeout(() => {
        void this.completeSimulatedPayment(
          result.attempt.id,
        ).catch((error: unknown) => {
          this.logger.error(
            'Automatic simulated payment confirmation failed.',
            error instanceof Error
              ? error.stack
              : undefined,
          );
        });
      }, 2500);

      timer.unref();
    }

    return result;
  }

  private async completeSimulatedPayment(
    attemptId: string,
  ): Promise<void> {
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
      attempt.payment.provider !== 'SIMULATED' ||
      attempt.payment.method !== 'ONLINE' ||
      attempt.payment.status !== 'PROCESSING' ||
      !attempt.providerAttemptRef
    ) {
      return;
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

    await this.providerEventsService.processSignedEvent(
      event,
    );
  }
}