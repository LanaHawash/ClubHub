import {
  Controller,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
  Get,
  Query,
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

import type {
  AuthenticatedRequest,
} from '../auth/jwt-auth.guard';

import {
  StudentCertificatesQueryDto,
} from './dto/student-certificates-query.dto';

@Controller('events/:id/certificates')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  AccountRole.STUDENT,
  AccountRole.SUPERVISOR,
  AccountRole.DEANSHIP,
)
export class EventCertificatesController {
  constructor(
    private readonly certificates:
      EventCertificatesService,
  ) {}

@Get()
@Header('Cache-Control', 'private, no-store')
@Header('Pragma', 'no-cache')
getCertificateOverview(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,

  @Query()
  query: StudentCertificatesQueryDto,
) {
  return this.certificates
    .getCertificateOverview(
      eventId,
      request.user.id,
      query,
    );
}


 @Post()
@Roles(AccountRole.STUDENT)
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