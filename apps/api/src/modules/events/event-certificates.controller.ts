import {
  Controller,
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

import {
  RolesGuard,
} from '../auth/roles.guard';

import {
  Roles,
} from '../auth/roles.decorator';

import {
  EventCertificatesService,
} from './event-certificates.service';

@Controller('events/:id/certificates')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class EventCertificatesController {
  constructor(
    private readonly certificates:
      EventCertificatesService,
  ) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  issueCertificates(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: {
      user: {
        id: string;
      };
    },
  ) {
    return this.certificates.issueCertificates(
      eventId,
      request.user.id,
    );
  }
}