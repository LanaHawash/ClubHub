import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  StreamableFile,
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
  PreviewEventCertificateConfigurationDto,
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

  @Post('preview')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  @Header('X-Content-Type-Options', 'nosniff')
  async previewConfiguration(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: PreviewEventCertificateConfigurationDto,
  ): Promise<StreamableFile> {
    const pdf = await this.configuration.previewConfiguration(
      eventId,
      request.user.id,
      dto.certificateConfiguration,
      dto.participationType,
    );

    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: 'inline; filename="certificate-preview.pdf"',
      length: pdf.length,
    });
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