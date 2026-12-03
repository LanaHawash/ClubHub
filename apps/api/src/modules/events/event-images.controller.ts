import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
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

import { randomUUID } from 'node:crypto';

import {
  mkdir,
  readFile,
  writeFile,
} from 'node:fs/promises';

import { join } from 'node:path';

import type { Response } from 'express';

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
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  MAX_IMAGE_SIZE,
  validateUploadedImage,
  isStoredImageFilename,
  getStoredImageMime,
} from '../../shared/uploads/image-validation';

import type {
  UploadedImage,
} from '../../shared/uploads/image-validation';

const IMAGE_DIR = join(
  process.cwd(),
  'uploads',
  'event-images',
);

@Controller()
export class EventImagesController {
  constructor(
    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  @Post('clubs/:clubId/event-images/upload')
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
  async upload(
    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Req()
    request: AuthenticatedRequest,

    @UploadedFile()
    file?: UploadedImage,
  ) {
    await this.clubAdminAssignments.assertCanManageClub(
      clubId,

      request.user.id,
    );

    const detected =
      validateUploadedImage(file);

    const filename =
      `${randomUUID()}.${detected.extension}`;

    await mkdir(IMAGE_DIR, {
      recursive: true,
    });

    await writeFile(
      join(IMAGE_DIR, filename),

      file!.buffer,

      {
        flag: 'wx',
      },
    );

    return {
      url: `/api/events/images/${filename}`,
    };
  }

  @Get('events/images/:filename')
  async getImage(
    @Param('filename')
    filename: string,

    @Res({ passthrough: true })
    response: Response,
  ) {
    if (!isStoredImageFilename(filename)) {
      throw new NotFoundException(
        'Image not found.',
      );
    }

    let buffer: Buffer;

    try {
      buffer = await readFile(
        join(IMAGE_DIR, filename),
      );
    } catch {
      throw new NotFoundException(
        'Image not found.',
      );
    }

    response.setHeader(
      'Content-Type',

      getStoredImageMime(filename),
    );

    response.setHeader(
      'X-Content-Type-Options',

      'nosniff',
    );

    return new StreamableFile(buffer);
  }
}