import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import {
  StudentsController,
} from './students.controller';

import {
  StudentsService,
} from './students.service';

import {
  StudentPhotoController,
} from './student-photo.controller';

import {
  StudentPhotoService,
} from './student-photo.service';

import {
  JwtAuthGuard,
} from '../auth/jwt-auth.guard';

import {
  RolesGuard,
} from '../auth/roles.guard';

@Module({
  imports: [
    JwtModule.register({}),
  ],

  controllers: [
    StudentsController,

    StudentPhotoController,
  ],

  providers: [
    StudentsService,

    StudentPhotoService,

    JwtAuthGuard,

    RolesGuard,
  ],
})
export class StudentsModule {}