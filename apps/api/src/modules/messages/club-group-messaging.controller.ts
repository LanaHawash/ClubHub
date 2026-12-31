import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { Throttle } from '@nestjs/throttler';

import {
  JwtAuthGuard,
} from '../auth/jwt-auth.guard';

import {
  MessagesRateLimitGuard,
} from './messages-rate-limit.guard';

import {
  ClubGroupMessagingService,
} from './club-group-messaging.service';

import {
  ClubGroupScopeDto,
  ClubGroupMessageQueryDto,
  SendClubGroupMessageDto,
  MarkClubGroupReadDto,
  UpdateClubGroupModeDto,
} from './dto/club-group-messaging.dto';

@Controller('club-group-messages')
@UseGuards(JwtAuthGuard)
export class ClubGroupMessagingController {
  constructor(
    private readonly service:
      ClubGroupMessagingService,
  ) {}
@Get()
@Header('Cache-Control', 'private, no-store')
listGroups(
  @Req() request: {
    user: { id: string };
  },

  @Query()
  query: ClubGroupScopeDto,
) {
  return this.service.listGroups(
    request.user.id,
    query.context,
  );
}

  @Get(':clubId')
  @Header('Cache-Control', 'private, no-store')
  getConversation(
    @Req() request: {
      user: { id: string };
    },

    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Query()
    query: ClubGroupScopeDto,
  ) {
    return this.service.getConversation(
      request.user.id,
      clubId,
      query.context,
    );
  }

  @Get(':clubId/messages')
  @Header('Cache-Control', 'private, no-store')
  listMessages(
    @Req() request: {
      user: { id: string };
    },

    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Query()
    query: ClubGroupMessageQueryDto,
  ) {
    return this.service.listMessages(
      request.user.id,
      clubId,
      query.context,
      query.beforeSequence,
      query.limit,
    );
  }

  @Post(':clubId/messages')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(MessagesRateLimitGuard)
  @Throttle({
    default: {
      limit: 1000,
      ttl: 60000,
    },
  })
  sendMessage(
    @Req() request: {
      user: { id: string };
    },

    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Body()
    dto: SendClubGroupMessageDto,
  ) {
    return this.service.sendMessage(
      request.user.id,
      clubId,
      dto.context,
      dto.clientMessageId,
      dto.body,
    );
  }

  @Patch(':clubId/read')
  @Header('Cache-Control', 'private, no-store')
  markRead(
    @Req() request: {
      user: { id: string };
    },

    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Body()
    dto: MarkClubGroupReadDto,
  ) {
    return this.service.markRead(
      request.user.id,
      clubId,
      dto.context,
      dto.throughSequence,
    );
  }

  @Get(':clubId/unread-count')
  @Header('Cache-Control', 'private, no-store')
  unreadCount(
    @Req() request: {
      user: { id: string };
    },

    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Query()
    query: ClubGroupScopeDto,
  ) {
    return this.service.unreadCount(
      request.user.id,
      clubId,
      query.context,
    );
  }

  @Patch(':clubId/mode')
  @Header('Cache-Control', 'private, no-store')
  updateMode(
    @Req() request: {
      user: { id: string };
    },

    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Body()
    dto: UpdateClubGroupModeDto,
  ) {
    return this.service.updateMode(
      request.user.id,
      clubId,
      dto.context,
      dto.mode,
    );
  }
}
