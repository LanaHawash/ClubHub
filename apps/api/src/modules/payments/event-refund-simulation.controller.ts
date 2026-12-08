import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
  BadRequestException,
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
  EventRefundSimulationService,
} from './event-refund-simulation.service';

@Controller('payments/simulation')
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
@Roles(AccountRole.DEANSHIP)
export class EventRefundSimulationController {
  constructor(
    private readonly simulation:
      EventRefundSimulationService,
  ) {}

  @Post('refunds/:refundId/outcome')
  simulateRefundOutcome(
    @Param('refundId', ParseUUIDPipe)
    refundId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    if (
      !body ||

      typeof body !== 'object' ||

      Array.isArray(body) ||

      Object.keys(body).length !== 1 ||

      !('outcome' in body)
    ) {
      throw new BadRequestException(
        'A valid refund outcome is required.',
      );
    }

    const outcome =
      body.outcome;

    if (
      outcome !== 'SUCCEEDED' &&

      outcome !== 'FAILED' &&

      outcome !== 'UNKNOWN'
    ) {
      throw new BadRequestException(
        'Invalid refund outcome.',
      );
    }

    return this.simulation.simulateOutcome(
      request.user.id,

      refundId,

      outcome,
    );
  }
}