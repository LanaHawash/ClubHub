import {
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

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
  AutomaticPaymentSimulationService,
} from './automatic-payment-simulation.service';

@Controller()
export class OnlinePaymentsController {
  constructor(
    private readonly onlinePaymentsService:
      OnlinePaymentsService,

    private readonly automaticSimulation:
      AutomaticPaymentSimulationService,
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
      await this.onlinePaymentsService
        .initiateOnlinePayment(
          request.user.id,

          applicationId,
        );

    if (
      result.payment.provider ===
        'SIMULATED' &&

      !result.existingAttempt
    ) {
      this.automaticSimulation.schedule(
        result.attempt.id,
      );
    }

    return result;
  }
}