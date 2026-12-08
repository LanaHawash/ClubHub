import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  JwtAuthGuard,
} from '../auth/jwt-auth.guard';

import {
  RolesGuard,
} from '../auth/roles.guard';

import {
  AutomaticPaymentSimulationService,
} from './automatic-payment-simulation.service';

import {
  Roles,
} from '../auth/roles.decorator';

import {
  EventPaymentsService,
} from './event-payments.service';

import {
  EventOnlinePaymentsService,
} from './event-online-payments.service';

import type {
  AuthenticatedRequest,
} from '../auth/jwt-auth.guard';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STUDENT')
export class EventPaymentsController {
  constructor(
    private readonly eventPayments:
      EventPaymentsService,

       private readonly eventOnlinePayments:
       EventOnlinePaymentsService,

       private readonly automaticSimulation:
       AutomaticPaymentSimulationService,
  ) {}

  private assertEmptyBody(
    body: unknown,
  ): void {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 0
    ) {
      throw new BadRequestException(
        'The request body must be an empty object.',
      );
    }
  }

  @Post('event-registrations/:id/payments/cash')
  selectCash(
    @Param('id', ParseUUIDPipe)
    registrationId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    this.assertEmptyBody(body);

    return this.eventPayments.selectCashPayment(
      request.user.id,
      registrationId,
    );
  }

@Post('event-registrations/:id/payments/online')
async initiateOnlinePayment(
  @Param('id', ParseUUIDPipe)
  registrationId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  body: unknown,
) {
  this.assertEmptyBody(body);

  const result =
await this.eventOnlinePayments
      .initiateOnlinePayment(
        request.user.id,
        registrationId,
      );

  if (
    result.payment.provider === 'SIMULATED' &&
    !result.existingAttempt
  ) {
    this.automaticSimulation.schedule(
      result.attemptId,
    );
  }

  return result;
}

  @Get('event-registrations/:id/payments')
  getPaymentHistory(
    @Param('id', ParseUUIDPipe)
    registrationId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.eventPayments.getPaymentHistory(
      request.user.id,
      registrationId,
    );
  }

  @Get('events/:id/payments/cash')
  getPendingCash(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.eventPayments.getPendingCashPayments(
      request.user.id,
      eventId,
    );
  }

  @Post('events/:id/payments/:paymentId/confirm-cash')
  confirmCash(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('paymentId', ParseUUIDPipe)
    paymentId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'Invalid cash confirmation request.',
      );
    }

    const fields =
      Object.keys(body);

    const cashReceived =
      'cashReceived' in body &&
      body.cashReceived === true;

    if (
      fields.length !== 0 &&
      (
        fields.length !== 1 ||
        !cashReceived
      )
    ) {
      throw new BadRequestException(
        'Cash receipt acknowledgement must be explicitly true.',
      );
    }

    return this.eventPayments.confirmCashPayment(
      request.user.id,

      eventId,

      paymentId,

      cashReceived,
    );
  }
}