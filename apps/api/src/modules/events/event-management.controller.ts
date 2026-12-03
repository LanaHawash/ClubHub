import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
}