import {
  Controller,
  Get,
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
  EventManagementQueryDto,
} from './dto/event-management-query.dto';

import {
  EventRevisionDecisionsService,
} from './event-revision-decisions.service';

@Controller('event-revisions/me')
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
@Roles(
  AccountRole.STUDENT,
  AccountRole.SUPERVISOR,
  AccountRole.DEANSHIP,
)
export class EventRevisionDecisionsController {
  constructor(
    private readonly decisions:
      EventRevisionDecisionsService,
  ) {}

  @Get('pending-decisions')
  findPendingDecisions(
    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: EventManagementQueryDto,
  ) {
    return this.decisions.findPendingDecisions(
      request.user.id,
      query.page,
      query.limit,
    );
  }
}