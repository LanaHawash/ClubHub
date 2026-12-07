import {
  BadRequestException,
  Body,
  Controller,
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
  EventRegistrationsService,
} from './event-registrations.service';


import {
  EventRegistrationQueryDto,
} from './dto/event-registration-query.dto';


@Controller()
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
@Roles(AccountRole.STUDENT)
export class EventRegistrationsController {
  constructor(
    private readonly registrations:
      EventRegistrationsService,
  ) {}

 @Post('events/:id/registrations')
  register(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    if (
      body === null ||

      typeof body !== 'object' ||

      Array.isArray(body) ||

      Object.keys(body).length !== 0
    ) {
      throw new BadRequestException(
        'Registration requires an empty request body.',
      );
    }

       return this.registrations.register(
      eventId,

      request.user.id,
    );
  }

  @Get('students/me/registrations')
  getMyRegistrations(
    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: EventRegistrationQueryDto,
  ) {
    return this.registrations.findMyRegistrations(
      request.user.id,

      query,
    );
  }

  @Get('event-registrations/:id')
  getOwnRegistration(
    @Param('id', ParseUUIDPipe)
    registrationId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.registrations.findOwnRegistration(
      registrationId,

      request.user.id,
    );
  }
}


  