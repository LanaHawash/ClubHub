import { jest } from '@jest/globals';

import {
  GUARDS_METADATA,
} from '@nestjs/common/constants';

import { Reflector } from '@nestjs/core';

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
  StudentPhotoController,
} from './student-photo.controller';

import {
  StudentPhotoService,
} from './student-photo.service';

describe('StudentPhotoController', () => {
  const reflector = new Reflector();

  const serviceMock = {
    uploadPhoto: jest.fn(),
    removePhoto: jest.fn(),
    getPhoto: jest.fn(),
  };

  let controller: StudentPhotoController;

  const request = {
    user: {
      id: 'student-account-1',
      role: AccountRole.STUDENT,
    },
  } as unknown as AuthenticatedRequest;

  beforeEach(() => {
    jest.clearAllMocks();

    controller = new StudentPhotoController(
      serviceMock as unknown as StudentPhotoService,
    );
  });

  it('restricts photo upload to students', () => {
    const roles = reflector.get(
      'roles',
      StudentPhotoController.prototype.uploadPhoto,
    );

    expect(roles).toEqual([
      AccountRole.STUDENT,
    ]);
  });

  it('restricts photo removal to students', () => {
    const roles = reflector.get(
      'roles',
      StudentPhotoController.prototype.removePhoto,
    );

    expect(roles).toEqual([
      AccountRole.STUDENT,
    ]);
  });

  it('protects photo upload with authentication and role guards', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      StudentPhotoController.prototype.uploadPhoto,
    );

    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(RolesGuard);
  });

  it('protects photo removal with authentication and role guards', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      StudentPhotoController.prototype.removePhoto,
    );

    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(RolesGuard);
  });

    it('uses the authenticated account for photo upload', async () => {
    const file = {
      buffer: Buffer.from([
        137, 80, 78, 71, 13, 10, 26, 10,
      ]),
      mimetype: 'image/png',
    };

    await controller.uploadPhoto(request, file);

    expect(
      serviceMock.uploadPhoto,
    ).toHaveBeenCalledWith(
      'student-account-1',
      file,
    );
  });

  it('uses the authenticated account for photo removal', async () => {
    await controller.removePhoto(request);

    expect(
      serviceMock.removePhoto,
    ).toHaveBeenCalledWith(
      'student-account-1',
    );
  });

  it('allows public retrieval of current profile images', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      StudentPhotoController.prototype.getPhoto,
    );

    expect(guards).toBeUndefined();
  });
});