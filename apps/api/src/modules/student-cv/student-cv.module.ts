import {
  Module,
} from '@nestjs/common';

import {
  JwtModule,
} from '@nestjs/jwt';

import {
  AuthModule,
} from '../auth/auth.module';

import {
  EventsModule,
} from '../events/events.module';

import {
  StudentCvController,
} from './student-cv.controller';

import {
  StudentCvService,
} from './student-cv.service';

import {
  StudentCvSourcesService,
} from './student-cv-sources.service';

@Module({
  imports: [
    AuthModule,
    EventsModule,
    JwtModule.register({}),
  ],

  controllers: [
    StudentCvController,
  ],

  providers: [
    StudentCvService,
    StudentCvSourcesService,
  ],
})
export class StudentCvModule {}