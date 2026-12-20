import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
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
  EventAttendanceService,
} from './event-attendance.service';

import {
  RecordQrAttendanceDto,
  RecordShortCodeAttendanceDto,
  RecordManualAttendanceDto,
} from './dto/event-attendance.dto';

@Controller('events/:id/attendance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class EventAttendanceController {
  constructor(
    private readonly attendance:
      EventAttendanceService,
  ) {}

 @Get()
@Roles(
  AccountRole.STUDENT,
  AccountRole.SUPERVISOR,
  AccountRole.DEANSHIP,
)
@Header('Cache-Control', 'private, no-store')
getRoster(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.attendance.getAttendanceRoster(
      eventId,
      request.user.id,
    );
  }

  @Post('qr')
  @HttpCode(200)
  recordQr(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: RecordQrAttendanceDto,
  ) {
    return this.attendance.recordQrAttendance(
      eventId,
      request.user.id,
      dto.payload,
    );
  }

  @Post('short-code')
  @HttpCode(200)
  recordShortCode(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: RecordShortCodeAttendanceDto,
  ) {
    return this.attendance.recordShortCodeAttendance(
      eventId,
      request.user.id,
      dto.shortCode,
    );
  }

  @Post('manual')
  @HttpCode(200)
  recordManual(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: RecordManualAttendanceDto,
  ) {
    return this.attendance.recordManualAttendance(
      eventId,
      request.user.id,
      dto.registrationId,
      dto.present,
    );
  }

  @Post('finalize')
  @HttpCode(200)
  finalize(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.attendance.finalizeAttendance(
      eventId,
      request.user.id,
    );
  }
}