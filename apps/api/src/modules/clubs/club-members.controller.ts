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
  ClubMembersService,
} from './club-members.service';

@Controller('clubs/:clubId/admin/members')
@UseGuards(
  JwtAuthGuard,

  RolesGuard,
)
@Roles(
  AccountRole.STUDENT,
  AccountRole.SUPERVISOR,
  AccountRole.DEANSHIP,
)
export class ClubMembersController {
  constructor(
    private readonly clubMembersService:
      ClubMembersService,
  ) {}

  @Get()
  getClubMembers(
    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.clubMembersService.getClubMembers(
      clubId,

      request.user.id,
    );
  }
}