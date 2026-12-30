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

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  StaffMessagingRecipientsService,
} from './staff-messaging-recipients.service';
import {
  CreateStaffConversationDto,
  StaffConversationQueryDto,
  StaffMessageQueryDto,
  SendStaffMessageDto,
  MarkStaffConversationReadDto,
  StaffMessagingScopeDto,
  StaffRecipientQueryDto,
} from './dto/staff-messaging.dto';

import {
  StaffMessagingService,
} from './staff-messaging.service';

import {
  MessagesRateLimitGuard,
} from './messages-rate-limit.guard';

type StaffMessageRequest = {
  user: {
    id: string;
  };
};

@Controller('staff-messages')
@UseGuards(JwtAuthGuard)
export class StaffMessagingController {
  constructor(
  private readonly staffMessagingService:
    StaffMessagingService,

  private readonly staffMessagingRecipientsService:
    StaffMessagingRecipientsService,
) {}

@Get('recipients')
@Header('Cache-Control', 'private, no-store')
listRecipients(
  @Req() request: StaffMessageRequest,
  @Query() query: StaffRecipientQueryDto,
) {
  return this.staffMessagingRecipientsService.listRecipients(
    request.user.id,
    query,
    query.search,
    query.limit,
    query.cursor,
  );
}

  @Get('conversations')
  @Header('Cache-Control', 'private, no-store')
  listConversations(
    @Req() request: StaffMessageRequest,
    @Query() query: StaffConversationQueryDto,
  ) {
    return this.staffMessagingService.listConversations(
      request.user.id,
      query,
      query.page,
      query.limit,
    );
  }

  @Post('conversations')
  @UseGuards(MessagesRateLimitGuard)
  @Throttle({
    default: {
      limit: 1000,
      ttl: 60000,
    },
  })
  @Header('Cache-Control', 'private, no-store')
  createConversation(
    @Req() request: StaffMessageRequest,
    @Body() dto: CreateStaffConversationDto,
  ) {
    return this.staffMessagingService.createConversation(
      request.user.id,
      dto,
      dto.recipientAccountId,
      dto.recipientScope,
    );
  }

  @Get('unread-count')
  @Header('Cache-Control', 'private, no-store')
  unreadCount(
    @Req() request: StaffMessageRequest,
    @Query() query: StaffMessagingScopeDto,
  ) {
    return this.staffMessagingService.unreadCount(
      request.user.id,
      query,
    );
  }

  @Get('conversations/:id/messages')
  @Header('Cache-Control', 'private, no-store')
  listMessages(
    @Req() request: StaffMessageRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StaffMessageQueryDto,
  ) {
    return this.staffMessagingService.listMessages(
      request.user.id,
      id,
      query,
      query.beforeSequence,
      query.limit,
    );
  }

  @Post('conversations/:id/messages')
  @UseGuards(MessagesRateLimitGuard)
  @Throttle({
    default: {
      limit: 1000,
      ttl: 60000,
    },
  })
  @Header('Cache-Control', 'private, no-store')
  sendMessage(
    @Req() request: StaffMessageRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendStaffMessageDto,
  ) {
    return this.staffMessagingService.sendMessage(
      request.user.id,
      id,
      dto,
      dto.clientMessageId,
      dto.body,
    );
  }

  @Patch('conversations/:id/read')
  @Header('Cache-Control', 'private, no-store')
  markRead(
    @Req() request: StaffMessageRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkStaffConversationReadDto,
  ) {
    return this.staffMessagingService.markRead(
      request.user.id,
      id,
      dto,
      dto.throughSequence,
    );
  }
}