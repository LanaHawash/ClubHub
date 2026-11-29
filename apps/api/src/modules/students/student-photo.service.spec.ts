import { jest } from '@jest/globals';

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  access,
  readFile,
  unlink,
} from 'node:fs/promises';

import { join } from 'node:path';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  StudentPhotoService,
} from './student-photo.service';

describe('StudentPhotoService', () => {
  let service: StudentPhotoService;

  let currentPhoto: string | null;

  const createdFiles = new Set<string>();

  const accountId = 'student-account-1';

  const imageDirectory = join(
    process.cwd(),
    'uploads',
    'student-photos',
  );

  const urlPrefix =
    '/api/uploads/student-photo/';

  const image = {
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
      'base64',
    ),

    mimetype: 'image/png',
  };

  const prismaMock = {
    account: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  function filenameFromUrl(url: string) {
    return url.slice(urlPrefix.length);
  }

  function filePath(url: string) {
    return join(
      imageDirectory,
      filenameFromUrl(url),
    );
  }

  async function upload() {
    const result =
      await service.uploadPhoto(
        accountId,
        image,
      );

    createdFiles.add(
      filePath(result.profilePhotoUrl),
    );

    return result.profilePhotoUrl;
  }

  beforeEach(() => {
    jest.resetAllMocks();

    currentPhoto = null;

    service = new StudentPhotoService(
      prismaMock as unknown as PrismaService,
    );

    prismaMock.account.findFirst.mockImplementation(
      async (args: unknown) => {
        const query = args as {
          where: {
            id?: string;
            profilePhotoUrl?: string;
          };
        };

        if (
          query.where.id &&
          query.where.id !== accountId
        ) {
          return null;
        }

        if (
          query.where.profilePhotoUrl &&
          query.where.profilePhotoUrl !== currentPhoto
        ) {
          return null;
        }

        return {
          id: accountId,
          profilePhotoUrl: currentPhoto,
        };
      },
    );

    prismaMock.account.updateMany.mockImplementation(
      async (args: unknown) => {
        const query = args as {
          where: {
            id: string;
            profilePhotoUrl: string | null;
          };

          data: {
            profilePhotoUrl: string | null;
          };
        };

        if (
          query.where.id !== accountId ||
          query.where.profilePhotoUrl !== currentPhoto
        ) {
          return { count: 0 };
        }

        currentPhoto =
          query.data.profilePhotoUrl;

        if (currentPhoto) {
          createdFiles.add(
            filePath(currentPhoto),
          );
        }

        return { count: 1 };
      },
    );
  });

  afterEach(async () => {
    for (const path of createdFiles) {
      try {
        await unlink(path);
      } catch (error) {
        if (
          (error as NodeJS.ErrnoException).code !==
          'ENOENT'
        ) {
          throw error;
        }
      }
    }

    createdFiles.clear();
  });

  it('uploads a photo and updates the student account', async () => {
    const url = await upload();

    expect(url).toMatch(
      /^\/api\/uploads\/student-photo\/[0-9a-f-]+\.png$/,
    );

    expect(currentPhoto).toBe(url);

    expect(
      await readFile(filePath(url)),
    ).toEqual(image.buffer);
  });

  it('retrieves the currently assigned photo', async () => {
    const url = await upload();

    const result =
      await service.getPhoto(
        filenameFromUrl(url),
      );

    expect(result).toEqual(image.buffer);
  });

  it('replaces the previous photo', async () => {
    const previousUrl = await upload();

    const newUrl = await upload();

    expect(newUrl).not.toBe(previousUrl);

    expect(currentPhoto).toBe(newUrl);

    expect(
      await readFile(filePath(newUrl)),
    ).toEqual(image.buffer);

    await expect(
      access(filePath(previousUrl)),
    ).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('rejects retrieval of a replaced photo', async () => {
    const previousUrl = await upload();

    await upload();

    await expect(
      service.getPhoto(
        filenameFromUrl(previousUrl),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('removes the photo from the account and filesystem', async () => {
    const url = await upload();

    const result =
      await service.removePhoto(accountId);

    expect(result).toEqual({
      profilePhotoUrl: null,
    });

    expect(currentPhoto).toBeNull();

    await expect(
      access(filePath(url)),
    ).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('rejects retrieval of a removed photo', async () => {
    const url = await upload();

    await service.removePhoto(accountId);

    await expect(
      service.getPhoto(
        filenameFromUrl(url),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('allows removal when no photo exists', async () => {
    const result =
      await service.removePhoto(accountId);

    expect(result).toEqual({
      profilePhotoUrl: null,
    });
  });

  it('rejects invalid images without updating the account', async () => {
    await expect(
      service.uploadPhoto(accountId, {
        buffer: Buffer.from('invalid image'),
        mimetype: 'image/png',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(
      prismaMock.account.updateMany,
    ).not.toHaveBeenCalled();
  });

  it('preserves the existing photo when replacement is invalid', async () => {
    const url = await upload();

    await expect(
      service.uploadPhoto(accountId, {
        buffer: Buffer.from('invalid'),
        mimetype: 'image/png',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(currentPhoto).toBe(url);

    expect(
      await readFile(filePath(url)),
    ).toEqual(image.buffer);
  });

  it('rejects an unavailable student account', async () => {
    await expect(
      service.uploadPhoto(
        'unknown-account',
        image,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(
      prismaMock.account.updateMany,
    ).not.toHaveBeenCalled();
  });

  it('rejects photo removal for an unavailable account', async () => {
    await expect(
      service.removePhoto('unknown-account'),
    ).rejects.toThrow(NotFoundException);
  });

  it('cleans up the new image when a concurrent update is detected', async () => {
    const previousUrl = await upload();

    let attemptedUrl = '';

    prismaMock.account.updateMany.mockImplementationOnce(
      async (args: unknown) => {
        const query = args as {
          data: {
            profilePhotoUrl: string;
          };
        };

        attemptedUrl =
          query.data.profilePhotoUrl;

        createdFiles.add(
          filePath(attemptedUrl),
        );

        return { count: 0 };
      },
    );

    await expect(
      service.uploadPhoto(accountId, image),
    ).rejects.toThrow(ConflictException);

    expect(currentPhoto).toBe(previousUrl);

    expect(attemptedUrl).not.toBe('');

    await expect(
      access(filePath(attemptedUrl)),
    ).rejects.toMatchObject({
      code: 'ENOENT',
    });

    expect(
      await readFile(filePath(previousUrl)),
    ).toEqual(image.buffer);
  });

  it('cleans up the new image when the database operation fails', async () => {
    const previousUrl = await upload();

    let attemptedUrl = '';

    prismaMock.account.updateMany.mockImplementationOnce(
      async (args: unknown) => {
        const query = args as {
          data: {
            profilePhotoUrl: string;
          };
        };

        attemptedUrl =
          query.data.profilePhotoUrl;

        createdFiles.add(
          filePath(attemptedUrl),
        );

        throw new Error('Database unavailable');
      },
    );

    await expect(
      service.uploadPhoto(accountId, image),
    ).rejects.toThrow('Database unavailable');

    expect(currentPhoto).toBe(previousUrl);

    await expect(
      access(filePath(attemptedUrl)),
    ).rejects.toMatchObject({
      code: 'ENOENT',
    });

    expect(
      await readFile(filePath(previousUrl)),
    ).toEqual(image.buffer);
  });

  it('rejects unsafe image filenames', async () => {
    await expect(
      service.getPhoto('../../secret.png'),
    ).rejects.toThrow(NotFoundException);

    expect(
      prismaMock.account.findFirst,
    ).not.toHaveBeenCalled();
  });

  it('rejects an image URL that is not assigned to a student', async () => {
    await expect(
      service.getPhoto(
        '550e8400-e29b-41d4-a716-446655440000.png',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('returns not found when the assigned image file is missing', async () => {
    const url = await upload();

    await unlink(filePath(url));

    await expect(
      service.getPhoto(
        filenameFromUrl(url),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('restricts photo updates to active student accounts', async () => {
    await upload();

    expect(
      prismaMock.account.updateMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: accountId,

          role: 'STUDENT',

          status: 'ACTIVE',

          universityStudentId: {
            not: null,
          },
        }),
      }),
    );
  });
});