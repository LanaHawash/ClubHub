import {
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
  EventManagementService,
} from './event-management.service';

import {
  EventManagementQueryDto,
} from './dto/event-management-query.dto';
import {
  EventInvitationQueryDto,
} from './dto/event-invitation-query.dto';

@Controller('clubs/:clubId')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class ClubEventManagementController {
  constructor(
    private readonly eventManagementService:
      EventManagementService,
  ) {}

@Get('events/manage')
@Roles(
  AccountRole.STUDENT,
  AccountRole.SUPERVISOR,
  AccountRole.DEANSHIP,
)
findManagedEvents(
    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Query()
    query: EventManagementQueryDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.eventManagementService.findManagedEvents(
      clubId,

      request.user.id,

      query,
    );
  }
  @Get('event-invitations')
findClubInvitations(
  @Param('clubId', ParseUUIDPipe)
  clubId: string,

  @Query()
  query: EventInvitationQueryDto,

  @Req()
  request: AuthenticatedRequest,
) {
  return this.eventManagementService.findClubInvitations(
    clubId,

    request.user.id,

    query,
  );
}
}