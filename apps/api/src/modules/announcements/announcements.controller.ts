import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  AccountRole,
} from '../../generated/prisma/client';

import {
  JwtAuthGuard,
} from '../auth/jwt-auth.guard';

import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../auth/jwt-auth.guard';

import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

import {
  OptionalJwtAuthGuard,
} from './guards/optional-jwt-auth.guard';

import {
  AnnouncementPaginationDto,
  AnnouncementManagementQueryDto,
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/announcements.dto';

import {
  AnnouncementsService,
} from './announcements.service';

type OptionalAnnouncementRequest = {
  user?: AuthenticatedUser;
};

@Controller('announcements')
export class AnnouncementsController {
  constructor(
    private readonly announcementsService:
      AnnouncementsService,
  ) {}

    @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  listPublic(
    @Req() request: OptionalAnnouncementRequest,
    @Query() query: AnnouncementPaginationDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.vary('Authorization');

    return this.announcementsService.listPublic(
      request.user?.id,
      query,
    );
  }
}

@Controller('announcements/manage')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.DEANSHIP)
export class AnnouncementsManagementController {
  constructor(
    private readonly announcementsService:
      AnnouncementsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: AnnouncementManagementQueryDto,
  ) {
    return this.announcementsService.listManagement(
      request.user.id,
      query,
    );
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  get(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.announcementsService.getManagement(
      request.user.id,
      id,
    );
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateAnnouncementDto,
  ) {
    return this.announcementsService.createDraft(
      request.user.id,
      dto,
    );
  }

  @Patch(':id')
  @Header('Cache-Control', 'private, no-store')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAnnouncementDto,
  ) {
    return this.announcementsService.updateDraft(
      request.user.id,
      id,
      dto,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'private, no-store')
  async delete(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.announcementsService.deleteDraft(
      request.user.id,
      id,
    );
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  publish(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.announcementsService.publish(
      request.user.id,
      id,
    );
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  withdraw(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.announcementsService.withdraw(
      request.user.id,
      id,
    );
  }

  @Post(':id/republication')
  @Header('Cache-Control', 'private, no-store')
  republication(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.announcementsService.createRepublication(
      request.user.id,
      id,
    );
  }
}