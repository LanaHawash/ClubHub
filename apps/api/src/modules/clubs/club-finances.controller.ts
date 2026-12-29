import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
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
  ClubFinancesService,
} from './club-finances.service';

@Controller('clubs/:clubId/admin/finances')
@UseGuards(
  JwtAuthGuard,

  RolesGuard,
)
@Roles(
  AccountRole.STUDENT,

  // Staff can look at a club's finances, see ClubFinancesService.
  AccountRole.SUPERVISOR,

  AccountRole.DEANSHIP,
)
export class ClubFinancesController {
  constructor(
    private readonly clubFinancesService:
      ClubFinancesService,
  ) {}

  @Get('memberships')
  getMembershipFinances(
    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Req()
    request: AuthenticatedRequest,

    @Query('year')
    year?: string,
  ) {
    if (
      year !== undefined &&
      (
        typeof year !== 'string' ||
        !/^\d{4}$/.test(year)
      )
    ) {
      throw new BadRequestException(
        'Reporting year must use YYYY format.',
      );
    }

    return this.clubFinancesService.getMembershipFinances(
      clubId,

      request.user.id,

      year === undefined
        ? undefined
        : Number(year),
    );
  }
}