import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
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
  MembershipApplicationsService,
} from './membership-applications.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class MembershipApplicationsController {
  constructor(
    private readonly applicationsService:
      MembershipApplicationsService,
  ) {}

  @Post('clubs/:id/applications')
  createApplication(
    @Param('id', ParseUUIDPipe)
    clubId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.applicationsService.createOrdinaryApplication(
      request.user.id,
      clubId,
    );
  }

  @Get('membership-applications/:id/status')
  getApplicationStatus(
    @Param('id', ParseUUIDPipe)
    applicationId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.applicationsService.getApplicationStatus(
      request.user.id,
      applicationId,
    );
  }
@Post('membership-applications/:id/cancel')
cancelCashApplication(
  @Param('id', ParseUUIDPipe)
  applicationId: string,

  @Req()
  request: AuthenticatedRequest,
) {
  return this.applicationsService.cancelCashApplication(
    request.user.id,
    applicationId,
  );
}
  @Get('students/me/memberships')
  getMyMemberships(
    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.applicationsService.getStudentMemberships(
      request.user.id,
    );
  }
}