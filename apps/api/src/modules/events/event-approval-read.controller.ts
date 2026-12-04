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
  EventApprovalReadService,
} from './event-approval-read.service';

import {
  EventApprovalQueryDto,

  EventApprovalHistoryQueryDto,
} from './dto/event-approval-query.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class EventApprovalReadController {
  constructor(
    private readonly approvalReadService:
      EventApprovalReadService,
  ) {}

  @Get('approvals/pending')
  @Roles(
    AccountRole.SUPERVISOR,

    AccountRole.DEANSHIP,
  )
  findPendingApprovals(
    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: EventApprovalQueryDto,
  ) {
    return this.approvalReadService
      .findPendingApprovals(
        request.user.id,

        query,
      );
  }

  @Get('approvals/history')
  @Roles(
    AccountRole.SUPERVISOR,

    AccountRole.DEANSHIP,
  )
  findMyDecisions(
    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: EventApprovalHistoryQueryDto,
  ) {
    return this.approvalReadService
      .findMyDecisions(
        request.user.id,

        query,
      );
  }

  @Get('events/:id/approvals')
  @Roles(
    AccountRole.STUDENT,

    AccountRole.SUPERVISOR,

    AccountRole.DEANSHIP,
  )
  findEventApprovalHistory(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.approvalReadService
      .findEventApprovalHistory(
        eventId,

        request.user.id,
      );
  }
}