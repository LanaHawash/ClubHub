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
Patch,
Query,
} from '@nestjs/common';

import {
  AccountRole,
  EventWithdrawalStatus,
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
  EventWithdrawalsService,
} from './event-withdrawals.service';

@Controller()
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
@Roles(AccountRole.STUDENT)
export class EventWithdrawalsController {
  constructor(
    private readonly withdrawals:
      EventWithdrawalsService,
  ) {}

  @Post('event-registrations/:id/cancel')
  cancelRegistration(
    @Param('id', ParseUUIDPipe)
    registrationId: string,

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
        'Cancellation requires an empty request body.',
      );
    }

    return this.withdrawals.cancelRegistration(
      registrationId,
      request.user.id,
    );
  }

  @Post('event-registrations/:id/withdrawals')
  requestWithdrawal(
    @Param('id', ParseUUIDPipe)
    registrationId: string,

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
        'Invalid withdrawal request body.',
      );
    }

    const input =
      body as Record<string, unknown>;

    if (
      Object.keys(input).some(
        key => key !== 'reason',
      )
    ) {
      throw new BadRequestException(
        'Only the withdrawal reason may be supplied.',
      );
    }

    const reason = input.reason;

    if (
      reason !== undefined &&
      (
        typeof reason !== 'string' ||
        reason.length > 1000
      )
    ) {
      throw new BadRequestException(
        'Withdrawal reason must be a string of at most 1000 characters.',
      );
    }

    return this.withdrawals.requestWithdrawal(
      registrationId,
      request.user.id,
      typeof reason === 'string'
        ? reason
        : undefined,
    );
  }

  @Post(
  'event-registrations/:id/material-change-withdrawal',
)
requestMaterialChangeWithdrawal(
  @Param('id', ParseUUIDPipe)
  registrationId: string,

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
      'Invalid material-change withdrawal request.',
    );
  }

  const input =
    body as Record<string, unknown>;

  if (
    Object.keys(input).some(
      key =>
        key !== 'reason',
    )
  ) {
    throw new BadRequestException(
      'Only the withdrawal reason may be supplied.',
    );
  }

  const reason =
    input.reason;

  if (
    reason !== undefined &&

    (
      typeof reason !== 'string' ||

      reason.length > 1000
    )
  ) {
    throw new BadRequestException(
      'Withdrawal reason must contain at most 1000 characters.',
    );
  }

  return this.withdrawals
    .requestMaterialChangeWithdrawal(
      registrationId,

      request.user.id,

      typeof reason === 'string'
        ? reason
        : undefined,
    );
}

    @Get('events/:id/withdrawals')
  listWithdrawals(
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
          !['status', 'page', 'limit'].includes(key),
      )
    ) {
      throw new BadRequestException(
        'Unsupported withdrawal query parameter.',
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

        !Object.values(
          EventWithdrawalStatus,
        ).includes(
          status as EventWithdrawalStatus,
        )
      )
    ) {
      throw new BadRequestException(
        'Invalid withdrawal status.',
      );
    }

    return this.withdrawals.listWithdrawals(
      eventId,

      request.user.id,

      {
        page,
        limit,

        status:
          status as EventWithdrawalStatus | undefined,
      },
    );
  }

  @Patch('events/:id/withdrawals/:requestId/decision')
  decideWithdrawal(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('requestId', ParseUUIDPipe)
    requestId: string,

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
        'Invalid withdrawal decision.',
      );
    }

    const input =
      body as Record<string, unknown>;

    if (
      Object.keys(input).some(
        key =>
          key !== 'decision' &&
          key !== 'note',
      )
    ) {
      throw new BadRequestException(
        'Unsupported withdrawal decision field.',
      );
    }

    if (
      input.decision !== 'APPROVE' &&
      input.decision !== 'DECLINE'
    ) {
      throw new BadRequestException(
        'Decision must be APPROVE or DECLINE.',
      );
    }

    if (
      input.note !== undefined &&
      (
        typeof input.note !== 'string' ||
        input.note.length > 1000
      )
    ) {
      throw new BadRequestException(
        'Decision note must contain at most 1000 characters.',
      );
    }

    return this.withdrawals.decideWithdrawal(
      eventId,

      requestId,

      request.user.id,

      input.decision,

      typeof input.note === 'string'
        ? input.note
        : undefined,
    );
  }

}