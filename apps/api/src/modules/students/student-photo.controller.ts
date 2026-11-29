import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import {
  FileInterceptor,
} from '@nestjs/platform-express';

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
  MAX_IMAGE_SIZE,
  getStoredImageMime,
} from '../../shared/uploads/image-validation';

import type {
  UploadedImage,
} from '../../shared/uploads/image-validation';

import {
  StudentPhotoService,
} from './student-photo.service';

@Controller('uploads/student-photo')
export class StudentPhotoController {
  constructor(
    private readonly studentPhotoService:
      StudentPhotoService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(AccountRole.STUDENT)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_IMAGE_SIZE,
        files: 1,
      },
    }),
  )
  uploadPhoto(
    @Req()
    request: AuthenticatedRequest,

    @UploadedFile()
    file?: UploadedImage,
  ) {
    return this.studentPhotoService.uploadPhoto(
      request.user.id,
      file,
    );
  }

  @Delete()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(AccountRole.STUDENT)
  removePhoto(
    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.studentPhotoService.removePhoto(
      request.user.id,
    );
  }

  @Get(':filename')
  async getPhoto(
    @Param('filename')
    filename: string,

    @Res({ passthrough: true })
    response: Response,
  ) {
    const buffer =
      await this.studentPhotoService.getPhoto(
        filename,
      );

    response.setHeader(
      'Content-Type',
      getStoredImageMime(filename),
    );

    response.setHeader(
      'X-Content-Type-Options',
      'nosniff',
    );

    response.setHeader(
      'Cache-Control',
      'no-store',
    );

    return new StreamableFile(buffer);
  }
}