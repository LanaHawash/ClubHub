import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';

import {
  EventsService,
} from './events.service';

import {
  PublicEventQueryDto,
} from './dto/public-event-query.dto';

@Controller()
export class EventsController {
  constructor(
    private readonly eventsService:
      EventsService,
  ) {}

  @Get('events')
  findAll(
    @Query()
    query: PublicEventQueryDto,
  ) {
    return this.eventsService.findAll(
      query,
    );
  }

  @Get('clubs/:clubId/events')
  findClubEvents(
    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Query()
    query: PublicEventQueryDto,
  ) {
    if (
      query.clubId &&

      query.clubId !== clubId
    ) {
      throw new BadRequestException(
        'The club filter conflicts with the requested club.',
      );
    }

    return this.eventsService.findAll({
      ...query,

      clubId,
    });
  }

  @Get('events/:id/availability')
getAvailability(
  @Param('id', ParseUUIDPipe)
  eventId: string,
) {
  return this.eventsService
    .getAvailability(eventId);
}

  @Get('events/:id')
  findOne(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.eventsService.findOne(
      id,
    );
  }
}