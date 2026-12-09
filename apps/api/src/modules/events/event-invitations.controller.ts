import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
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
  EventInvitationsService,
} from './event-invitations.service';

@Controller()
@UseGuards(
  JwtAuthGuard,

  RolesGuard,
)
@Roles(
  AccountRole.STUDENT,
)
export class EventInvitationsController {
  constructor(
    private readonly invitations:
      EventInvitationsService,
  ) {}

  @Get('students/me/event-invitations')
  @Header(
    'Cache-Control',

    'private, no-store',
  )
  @Header(
    'Pragma',

    'no-cache',
  )
  listOwnInvitations(
    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.invitations
      .listOwnInvitations(
        request.user.id,
      );
  }

  @Get('event-registrations/:id/invitation')
  @Header(
    'Cache-Control',

    'private, no-store',
  )
  @Header(
    'Pragma',

    'no-cache',
  )
  @Header(
    'Referrer-Policy',

    'no-referrer',
  )
  getOwnInvitation(
    @Param('id', ParseUUIDPipe)
    registrationId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.invitations
      .getOwnInvitation(
        registrationId,

        request.user.id,
      );
  }
}