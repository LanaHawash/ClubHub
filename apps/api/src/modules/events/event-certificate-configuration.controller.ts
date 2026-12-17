import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Put,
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
  EventCertificateConfigurationService,
} from './event-certificate-configuration.service';

import {
  UpdateEventCertificateConfigurationDto,
} from './dto/event-certificate-configuration.dto';

@Controller('events/:id/certificate-configuration')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class EventCertificateConfigurationController {
  constructor(
    private readonly configuration:
      EventCertificateConfigurationService,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  getConfiguration(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.configuration
      .getConfiguration(
        eventId,

        request.user.id,
      );
  }

  @Put()
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  updateConfiguration(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: UpdateEventCertificateConfigurationDto,
  ) {
    return this.configuration
      .updateConfiguration(
        eventId,

        request.user.id,

        dto.certificateConfiguration,
      );
  }
}