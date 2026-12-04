import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
  EventEligibilityService,
} from './event-eligibility.service';

@Controller('events')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class EventEligibilityController {
  constructor(
    private readonly eventEligibilityService:
      EventEligibilityService,
  ) {}

  @Get(':id/eligibility/me')
  getMyEligibility(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.eventEligibilityService
      .getStudentEligibility(
        eventId,

        request.user.id,
      );
  }
}