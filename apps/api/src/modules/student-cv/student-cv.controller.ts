import {
  Body,
  Controller,
  Get,
  Header,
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
  StudentCvService,
} from './student-cv.service';

import {
  SaveStudentCvDto,
} from './dto/save-student-cv.dto';

import type {
  StudentCvDraftResponse,
  StudentCvSources,
} from './student-cv.types';

@Controller('students/me/cv')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class StudentCvController {
  constructor(
    private readonly cv: StudentCvService,
  ) {}

  @Get('sources')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  getSources(
    @Req() request: AuthenticatedRequest,
  ): Promise<StudentCvSources> {
    return this.cv.getSources(
      request.user.id,
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  getDraft(
    @Req() request: AuthenticatedRequest,
  ): Promise<StudentCvDraftResponse> {
    return this.cv.getDraft(
      request.user.id,
    );
  }

  @Put()
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  saveDraft(
    @Req() request: AuthenticatedRequest,

    @Body() dto: SaveStudentCvDto,
  ): Promise<StudentCvDraftResponse> {
    return this.cv.saveDraft(
      request.user.id,
      dto,
    );
  }
}