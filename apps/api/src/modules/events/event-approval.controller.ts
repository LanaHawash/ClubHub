import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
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
  EventApprovalDto,
  EventRejectionDto,
} from './dto/event-approval.dto';

import {
  EventApprovalService,
} from './event-approval.service';

@Controller('events')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  AccountRole.SUPERVISOR,
  AccountRole.DEANSHIP,
)
export class EventApprovalController {
  constructor(
    private readonly eventApprovalService:
      EventApprovalService,
  ) {}

  @Patch(':id/approve')
  approve(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: EventApprovalDto,
  ) {
    return this.eventApprovalService.decide(
      eventId,

      request.user.id,

      dto,

      'APPROVED',
    );
  }

  @Patch(':id/reject')
  reject(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: EventRejectionDto,
  ) {
    return this.eventApprovalService.decide(
      eventId,

      request.user.id,

      dto,

      'REJECTED',
    );
  }
}