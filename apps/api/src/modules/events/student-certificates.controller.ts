import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
  Res,
StreamableFile,
} from '@nestjs/common';

import type {
  Response,
} from 'express';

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
  StudentCertificatesService,
} from './student-certificates.service';

import {
  StudentCertificatesQueryDto,
} from './dto/student-certificates-query.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class StudentCertificatesController {
  constructor(
    private readonly certificates:
      StudentCertificatesService,
  ) {}

  @Get('students/me/certificates')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  listOwnCertificates(
    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: StudentCertificatesQueryDto,
  ) {
    return this.certificates.listOwnCertificates(
      request.user.id,
      query,
    );
  }

  @Get('certificates/:id/download')
@Header('Cache-Control', 'private, no-store')
@Header('Pragma', 'no-cache')
@Header('X-Content-Type-Options', 'nosniff')
async downloadOwnCertificate(
  @Param('id', ParseUUIDPipe)
  certificateId: string,

  @Req()
  request: AuthenticatedRequest,

  @Res({ passthrough: true })
  response: Response,
) {
  const document =
    await this.certificates
      .downloadOwnCertificate(
        certificateId,

        request.user.id,
      );

  response.setHeader(
    'Content-Type',

    'application/pdf',
  );

  response.setHeader(
    'Content-Disposition',

    `attachment; filename="${document.filename}"`,
  );

  response.setHeader(
    'Content-Length',

    document.pdf.length,
  );

  return new StreamableFile(
    document.pdf,
  );
}

  @Get('certificates/:id')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  getOwnCertificate(
    @Param('id', ParseUUIDPipe)
    certificateId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.certificates.getOwnCertificate(
      certificateId,
      request.user.id,
    );
  }
}