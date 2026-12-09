import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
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
  CreateEventDto,
} from './dto/create-event.dto';

import {
  SaveEventDto,
} from './dto/save-event.dto';

import {
  DeleteEventDto,
} from './dto/delete-event.dto';

import {
  EventManagementService,
} from './event-management.service';

import {
  InviteEventClubDto,
  EventRevisionDto,
  DeclineEventInvitationDto,
} from './dto/event-collaboration.dto';
import {
  UpdateEventMeetingLinkDto,
} from './dto/update-event-meeting-link.dto';

import {
  UpdatePublishedEventMinorDto,
} from './dto/update-published-event-minor.dto';

@Controller('events')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.STUDENT)
export class EventManagementController {
  constructor(
    private readonly eventManagementService:
      EventManagementService,
  ) {}

  @Post()
  createDraft(
    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: CreateEventDto,
  ) {
    return this.eventManagementService.createDraft(
      request.user.id,
      dto,
    );
  }

  @Get(':id/manage')
  @Roles(
  AccountRole.STUDENT,

  AccountRole.SUPERVISOR,

  AccountRole.DEANSHIP,
)
  findManagedEvent(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.eventManagementService.findManagedEvent(
      eventId,
      request.user.id,
    );
  }

  @Put(':id')
  saveEvent(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: SaveEventDto,
  ) {
    return this.eventManagementService.saveEvent(
      eventId,

      request.user.id,

      dto,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteDraft(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Query()
    dto: DeleteEventDto,
  ): Promise<void> {
    await this.eventManagementService.deleteDraft(
      eventId,

      request.user.id,

      dto.expectedRevision,
    );
  }
@Post(':id/clubs')
inviteClub(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  dto: InviteEventClubDto,
) {
  return this.eventManagementService.inviteClub(
    eventId,

    request.user.id,

    dto,
  );
}

@Delete(':id/clubs/:clubId')
removeCollaboratingClub(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Param('clubId', ParseUUIDPipe)
  clubId: string,

  @Req()
  request: AuthenticatedRequest,

  @Query()
  dto: DeleteEventDto,
) {
  return this.eventManagementService.removeCollaboratingClub(
    eventId,

    clubId,

    request.user.id,

    dto.expectedRevision,
  );
}


@Patch(':id/minor')
updatePublishedMinorFields(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  dto: UpdatePublishedEventMinorDto,
) {
  return this.eventManagementService
    .updatePublishedMinorFields(
      eventId,

      request.user.id,

      dto,
    );
}

@Patch(':id/clubs/:clubId/accept')
acceptInvitation(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Param('clubId', ParseUUIDPipe)
  clubId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  dto: EventRevisionDto,
) {
  return this.eventManagementService.respondToInvitation(
    eventId,

    clubId,

    request.user.id,

    dto.expectedRevision,

    'ACCEPTED',
  );
}

@Patch(':id/clubs/:clubId/decline')
declineInvitation(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Param('clubId', ParseUUIDPipe)
  clubId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  dto: DeclineEventInvitationDto,
) {
  return this.eventManagementService.respondToInvitation(
    eventId,

    clubId,

    request.user.id,

    dto.expectedRevision,

    'DECLINED',

    dto.note,
  );
}

@Get(':id/clubs')
@Roles(
  AccountRole.STUDENT,

  AccountRole.SUPERVISOR,

  AccountRole.DEANSHIP,
)
findEventClubs(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,
) {
  return this.eventManagementService
    .findManagedEvent(
      eventId,

      request.user.id,
    )
    .then(event => ({
      organizer: event.club,

      collaborators:
        event.collaborators,

      revision:
        event.revision,
    }));
}
@Patch(':id/submit')
submitEvent(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  dto: EventRevisionDto,
) {
  return this.eventManagementService.submitEvent(
    eventId,

    request.user.id,

    dto.expectedRevision,
  );
}
@Patch(':id/meeting-link')
updateMeetingLink(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  dto: UpdateEventMeetingLinkDto,
) {
  return this.eventManagementService
    .updateMeetingLink(
      eventId,

      request.user.id,

      dto,
    );
}
}