import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
  Get,
Query,
} from '@nestjs/common';

import {
  AccountRole,
  EventRefundStatus,
PaymentMethod,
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
  EventRefundsService,
} from './event-refunds.service';

import {
  EventOnlineRefundsService,
} from './event-online-refunds.service';

@Controller()
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
@Roles(AccountRole.STUDENT)
export class EventRefundsController {
  constructor(
  private readonly refunds:
    EventRefundsService,
  private readonly onlineRefunds:
    EventOnlineRefundsService,
) {}

  @Post('events/:id/refunds/:refundId/confirm-cash')
  confirmCashRefund(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('refundId', ParseUUIDPipe)
    refundId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    if (
      body === null ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'Invalid refund confirmation.',
      );
    }

    const input =
      body as Record<string, unknown>;

    if (
      Object.keys(input).length !== 1 ||
      input.confirmed !== true
    ) {
      throw new BadRequestException(
        'Actual cash repayment must be explicitly confirmed.',
      );
    }

    return this.refunds.confirmCashRefund(
      eventId,
      refundId,
      request.user.id,
    );
  }
  @Get('events/:id/refunds')
  listRefunds(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: Record<string, unknown>,
  ) {
    if (
      Object.keys(query).some(
        key =>
          ![
            'status',
            'method',
            'page',
            'limit',
          ].includes(key),
      )
    ) {
      throw new BadRequestException(
        'Unsupported refund query parameter.',
      );
    }

    const page =
      query.page === undefined
        ? 1
        : Number(query.page);

    const limit =
      query.limit === undefined
        ? 25
        : Number(query.limit);

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger((page - 1) * limit)
    ) {
      throw new BadRequestException(
        'Invalid pagination.',
      );
    }

    const status = query.status;

    if (
      status !== undefined &&
      (
        typeof status !== 'string' ||
        !Object.values(EventRefundStatus).includes(
          status as EventRefundStatus,
        )
      )
    ) {
      throw new BadRequestException(
        'Invalid refund status.',
      );
    }

    const method = query.method;

    if (
      method !== undefined &&
      (
        typeof method !== 'string' ||
        !Object.values(PaymentMethod).includes(
          method as PaymentMethod,
        )
      )
    ) {
      throw new BadRequestException(
        'Invalid refund method.',
      );
    }

    return this.refunds.listRefunds(
      eventId,

      request.user.id,

      {
        page,
        limit,

        status:
          status as EventRefundStatus | undefined,

        method:
          method as PaymentMethod | undefined,
      },
    );
  }
  @Post('events/:id/refunds/:refundId/retry-online')
  retryOnlineRefund(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('refundId', ParseUUIDPipe)
    refundId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    if (
      body === null ||

      typeof body !== 'object' ||

      Array.isArray(body) ||

      Object.keys(body).length !== 0
    ) {
      throw new BadRequestException(
        'Online refund initiation requires an empty request body.',
      );
    }

    return this.onlineRefunds.initiateOrRetryRefund(
      eventId,

      refundId,

      request.user.id,
    );
  }
}