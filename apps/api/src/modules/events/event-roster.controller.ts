import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
  Header,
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
  EventRosterService,
} from './event-roster.service';

import {
  EventRosterQueryDto,
} from './dto/event-registration-query.dto';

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
export class EventRosterController {
  constructor(
    private readonly roster:
      EventRosterService,
  ) {}

  @Get(':id/registrations')
  findRoster(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: EventRosterQueryDto,
  ) {
    return this.roster.findRoster(
      eventId,

      request.user.id,

      query,
    );
  }

@Get(':id/registrations/export')
@Header(
  'Content-Type',
  'text/csv; charset=utf-8',
)
@Header(
  'Content-Disposition',
  'attachment; filename="event-roster.csv"',
)
@Header(
  'Cache-Control',
  'private, no-store',
)
exportRoster(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,

  @Query()
  query: EventRosterQueryDto,
) {
  return this.roster.exportRosterCsv(
    eventId,

    request.user.id,

    query,
  );
}


}