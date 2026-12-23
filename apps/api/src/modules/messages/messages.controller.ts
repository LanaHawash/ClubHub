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
  CreateConversationDto,
  SendMessageDto,
  ConversationQueryDto,
  MessageQueryDto,
  MarkConversationReadDto,
  MessagingContextDto
} from './dto/messages.dto';

import { MessagesService } from './messages.service';

type MessageRequest = {
  user: {
    id: string;
  };
};

import {
  MessagesRateLimitGuard,
} from './messages-rate-limit.guard';

@Controller('messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(
    private readonly messagesService: MessagesService,
  ) {}

  @Get('conversations')
  @Header('Cache-Control', 'private, no-store')
  listConversations(
    @Req() request: MessageRequest,
    @Query() query: ConversationQueryDto,
  ) {
    return this.messagesService.listConversations(
      request.user.id,
      query,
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
    @Req() request: MessageRequest,
    @Body() dto: CreateConversationDto,
  ) {
    return this.messagesService.createConversation(
      request.user.id,
      dto.clubId,
    );
  }

@Get('unread-count')
@Header('Cache-Control', 'private, no-store')
unreadCount(
  @Req() request: MessageRequest,
  @Query() query: MessagingContextDto,
) {
  return this.messagesService.unreadCount(
    request.user.id,
    query,
  );
}

  @Get('conversations/:id/messages')
  @Header('Cache-Control', 'private, no-store')
  listMessages(
    @Req() request: MessageRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: MessageQueryDto,
  ) {
    return this.messagesService.listMessages(
      request.user.id,
      id,
      query,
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
    @Req() request: MessageRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.sendMessage(
      request.user.id,
      id,
      dto,
    );
  }

 @Patch('conversations/:id/read')
@Header('Cache-Control', 'private, no-store')
markRead(
  @Req() request: MessageRequest,
  @Param('id', ParseUUIDPipe) id: string,
  @Body() dto: MarkConversationReadDto,
) {
  return this.messagesService.markRead(
    request.user.id,
    id,
    dto,
    dto.throughSequence,
  );
}
}