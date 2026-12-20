import {
  Controller,
  Get,
  Header,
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
  StudentEventActivityService,
} from './student-event-activity.service';

import {
  StudentEventActivityQueryDto,
} from './dto/student-event-activity-query.dto';

import type {
  StudentEventActivityResponseDto,
} from './dto/student-event-activity-response.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class StudentEventActivityController {
  constructor(
    private readonly activity:
      StudentEventActivityService,
  ) {}

  @Get('students/me/activity')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  getOwnActivity(
    @Req() request: AuthenticatedRequest,

    @Query() query: StudentEventActivityQueryDto,
  ): Promise<StudentEventActivityResponseDto> {
    return this.activity.getOwnActivity(
      request.user.id,
      query,
    );
  }
}