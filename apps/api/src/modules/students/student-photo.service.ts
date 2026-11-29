import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import {
  mkdir,
  readFile,
  writeFile,
  unlink,
} from 'node:fs/promises';

import { join } from 'node:path';

import {
  AccountRole,
  AccountStatus,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  validateUploadedImage,
  isStoredImageFilename,
} from '../../shared/uploads/image-validation';

import type {
  UploadedImage,
} from '../../shared/uploads/image-validation';

const IMAGE_DIR = join(
  process.cwd(),
  'uploads',
  'student-photos',
);

const PHOTO_URL_PREFIX =
  '/api/uploads/student-photo/';

@Injectable()
export class StudentPhotoService {
  private readonly logger =
    new Logger(StudentPhotoService.name);

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async getStudentAccount(
    accountId: string,
  ) {
    const account =
      await this.prisma.account.findFirst({
        where: {
          id: accountId,

          role: AccountRole.STUDENT,

          status: AccountStatus.ACTIVE,

          universityStudentId: {
            not: null,
          },
        },

        select: {
          id: true,

          profilePhotoUrl: true,
        },
      });

    if (!account) {
      throw new NotFoundException(
        'Student account not found.',
      );
    }

    return account;
  }

  private async deleteStoredFile(
    filename: string,
  ) {
    if (!isStoredImageFilename(filename)) {
      return;
    }

    try {
      await unlink(
        join(IMAGE_DIR, filename),
      );
    } catch (error) {
      const code =
        (error as NodeJS.ErrnoException).code;

      if (code !== 'ENOENT') {
        this.logger.warn(
          `Unable to remove student photo ${filename}.`,
        );
      }
    }
  }

  private async removePreviousPhoto(
    photoUrl: string | null,
  ) {
    if (
      !photoUrl ||
      !photoUrl.startsWith(PHOTO_URL_PREFIX)
    ) {
      return;
    }

    const filename = photoUrl.slice(
      PHOTO_URL_PREFIX.length,
    );

    await this.deleteStoredFile(filename);
  }

  async uploadPhoto(
    accountId: string,
    file?: UploadedImage,
  ) {
    const detected =
      validateUploadedImage(file);

    const account =
      await this.getStudentAccount(accountId);

    const filename =
      `${randomUUID()}.${detected.extension}`;

    const profilePhotoUrl =
      `${PHOTO_URL_PREFIX}${filename}`;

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

    try {
      const updated =
        await this.prisma.account.updateMany({
          where: {
            id: account.id,

            role: AccountRole.STUDENT,

            status: AccountStatus.ACTIVE,

            universityStudentId: {
              not: null,
            },

            profilePhotoUrl:
              account.profilePhotoUrl,
          },

          data: {
            profilePhotoUrl,
          },
        });

      if (updated.count !== 1) {
        throw new ConflictException(
          'Your profile photo changed. Please try again.',
        );
      }
    } catch (error) {
      await this.deleteStoredFile(filename);

      throw error;
    }

    await this.removePreviousPhoto(
      account.profilePhotoUrl,
    );

    return {
      profilePhotoUrl,
    };
  }

  async removePhoto(
    accountId: string,
  ) {
    const account =
      await this.getStudentAccount(accountId);

    const updated =
      await this.prisma.account.updateMany({
        where: {
          id: account.id,

          role: AccountRole.STUDENT,

          status: AccountStatus.ACTIVE,

          universityStudentId: {
            not: null,
          },

          profilePhotoUrl:
            account.profilePhotoUrl,
        },

        data: {
          profilePhotoUrl: null,
        },
      });

    if (updated.count !== 1) {
      throw new ConflictException(
        'Your profile photo changed. Please try again.',
      );
    }

    await this.removePreviousPhoto(
      account.profilePhotoUrl,
    );

    return {
      profilePhotoUrl: null,
    };
  }

  async getPhoto(
    filename: string,
  ): Promise<Buffer> {
    if (!isStoredImageFilename(filename)) {
      throw new NotFoundException(
        'Image not found.',
      );
    }

    const account =
      await this.prisma.account.findFirst({
        where: {
          role: AccountRole.STUDENT,

          universityStudentId: {
            not: null,
          },

          profilePhotoUrl:
            `${PHOTO_URL_PREFIX}${filename}`,
        },

        select: {
          id: true,
        },
      });

    if (!account) {
      throw new NotFoundException(
        'Image not found.',
      );
    }

    try {
      return await readFile(
        join(IMAGE_DIR, filename),
      );
    } catch {
      throw new NotFoundException(
        'Image not found.',
      );
    }
  }
}