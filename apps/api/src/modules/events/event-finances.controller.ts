import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  AccountRole,
} from '../../generated/prisma/client';

import {
  validateExpenseSnapshot,
} from '../../shared/events/event-expense-snapshot';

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
  EventFinancesService,
} from './event-finances.service';

@Controller('events')
@UseGuards(
  JwtAuthGuard,

  RolesGuard,
)
@Roles(
  AccountRole.STUDENT,

  AccountRole.SUPERVISOR,

  AccountRole.DEANSHIP,
)
export class EventFinancesController {
  constructor(
    private readonly finances:
      EventFinancesService,
  ) {}

  private readExpenseBody(
    body: unknown,

    requireAllFields: boolean,
  ): {
    label?: string;

    amount?: string;
  } {
    if (
      body === null ||

      typeof body !== 'object' ||

      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'Invalid expense request body.',
      );
    }

    const input =
      body as Record<string, unknown>;

    if (
      Object.keys(input).some(
        key =>
          key !== 'label' &&
          key !== 'amount',
      )
    ) {
      throw new BadRequestException(
        'Unsupported expense field.',
      );
    }

    if (
      requireAllFields &&

      (
        input.label === undefined ||

        input.amount === undefined
      )
    ) {
      throw new BadRequestException(
        'Expense label and amount are required.',
      );
    }

    if (
      input.label !== undefined &&

      typeof input.label !== 'string'
    ) {
      throw new BadRequestException(
        'Expense label must be a string.',
      );
    }

    if (
      input.amount !== undefined &&

      typeof input.amount !== 'string'
    ) {
      throw new BadRequestException(
        'Expense amount must be a decimal string.',
      );
    }

    return {
      label:
        input.label as string | undefined,

      amount:
        input.amount as string | undefined,
    };
  }

  @Get(':id/finances')
  getFinances(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.finances.getFinances(
      eventId,

      request.user.id,
    );
  }

  @Get(':id/expenses')
  listExpenses(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.finances.listExpenses(
      eventId,

      request.user.id,
    );
  }

  @Post(':id/expenses')
  @Roles(AccountRole.STUDENT)
  createExpense(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,

    @Headers('x-expense-snapshot')
    snapshot: string | undefined,
  ) {
    const input =
      this.readExpenseBody(
        body,

        true,
      );

    return this.finances.createExpense(
      eventId,

      request.user.id,

      {
        label:
          input.label!,

        amount:
          input.amount!,
      },

      validateExpenseSnapshot(snapshot),
    );
  }

  @Patch(':id/expenses/:expenseId')
  @Roles(AccountRole.STUDENT)
  updateExpense(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('expenseId', ParseUUIDPipe)
    expenseId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,

    @Headers('x-expense-snapshot')
    snapshot: string | undefined,
  ) {
    const input =
      this.readExpenseBody(
        body,

        false,
      );

    return this.finances.updateExpense(
      eventId,

      expenseId,

      request.user.id,

      input,

      validateExpenseSnapshot(snapshot),
    );
  }

  @Delete(':id/expenses/:expenseId')
  @Roles(AccountRole.STUDENT)
  removeExpense(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('expenseId', ParseUUIDPipe)
    expenseId: string,

    @Req()
    request: AuthenticatedRequest,

    @Headers('x-expense-snapshot')
    snapshot: string | undefined,
  ) {
    return this.finances.removeExpense(
      eventId,

      expenseId,

      request.user.id,

      validateExpenseSnapshot(snapshot),
    );
  }

  @Post(':id/expenses/file')
  @Roles(AccountRole.STUDENT)
  fileExpenses(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,

    @Headers('x-expense-snapshot')
    snapshot: string | undefined,
  ) {
    if (
      body === null ||

      typeof body !== 'object' ||

      Array.isArray(body) ||

      Object.keys(body).length !== 0
    ) {
      throw new BadRequestException(
        'Expense filing requires an empty request body.',
      );
    }

    return this.finances.fileExpenses(
      eventId,

      request.user.id,

      validateExpenseSnapshot(snapshot),
    );
  }
}