import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  AccountRole,
} from '../../generated/prisma/client';

import type {
  Event,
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
  EventCancellationService,
} from './event-cancellation.service';

function validateObject(
  body: unknown,

  allowedKeys: string[],
): Record<string, unknown> {
  if (
    body === null ||

    typeof body !== 'object' ||

    Array.isArray(body)
  ) {
    throw new BadRequestException(
      'Invalid cancellation request body.',
    );
  }

  const input =
    body as Record<string, unknown>;

  if (
    Object.keys(input).some(
      key => !allowedKeys.includes(key),
    )
  ) {
    throw new BadRequestException(
      'Unsupported cancellation request field.',
    );
  }

  return input;
}

function readReason(
  body: unknown,
): string {
  const input =
    validateObject(
      body,
      ['reason'],
    );

  if (
    typeof input.reason !== 'string' ||

    !input.reason.trim() ||

    input.reason.length > 1000
  ) {
    throw new BadRequestException(
      'A cancellation reason of at most 1000 characters is required.',
    );
  }

  return input.reason.trim();
}

function readNote(
  input: Record<string, unknown>,
): string | undefined {
  if (input.note === undefined) {
    return undefined;
  }

  if (
    typeof input.note !== 'string' ||

    input.note.length > 1000
  ) {
    throw new BadRequestException(
      'Decision note must contain at most 1000 characters.',
    );
  }

  return input.note.trim();
}

/*
 * Never expose the complete Event record
 * from cancellation endpoints.
 */
function serializeCancellationEvent(
  event: Event,
) {
  return {
    id: event.id,

    clubId: event.clubId,

    title: event.title,

    status: event.status,

    revision: event.revision,

    startsAt: event.startsAt,

    endsAt: event.endsAt,

    registrationOpen:
      event.registrationOpen,

    registrationFrozenAt:
      event.registrationFrozenAt,

    cancelledAt:
      event.cancelledAt,

    cancelledByAccountId:
      event.cancelledByAccountId,

    cancellationReason:
      event.cancellationReason,
  };
}

@Controller('events/:id')
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
export class EventCancellationController {
  constructor(
    private readonly cancellations:
      EventCancellationService,
  ) {}

  @Post('cancellation-requests')
  @Roles(
    AccountRole.STUDENT,
    AccountRole.SUPERVISOR,
  )
  requestCancellation(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    return this.cancellations.requestCancellation(
      eventId,

      request.user.id,

      readReason(body),
    );
  }

  @Get('cancellation-requests')
  @Roles(
    AccountRole.STUDENT,
    AccountRole.SUPERVISOR,
    AccountRole.DEANSHIP,
  )
  listCancellationRequests(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Query()
    query: Record<string, unknown>,
  ) {
    if (
      Object.keys(query).some(
        key =>
          key !== 'page' &&
          key !== 'limit',
      )
    ) {
      throw new BadRequestException(
        'Unsupported cancellation query parameter.',
      );
    }

    return this.cancellations.listCancellationRequests(
      eventId,

      request.user.id,

      {
        page:
          query.page === undefined
            ? 1
            : Number(query.page),

        limit:
          query.limit === undefined
            ? 25
            : Number(query.limit),
      },
    );
  }

  @Patch(
    'cancellation-requests/:requestId/organizer-decision',
  )
  @Roles(AccountRole.STUDENT)
  decideRecommendation(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('requestId', ParseUUIDPipe)
    requestId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const input =
      validateObject(
        body,
        ['decision', 'note'],
      );

    if (
      input.decision !== 'FORWARD' &&
      input.decision !== 'DECLINE'
    ) {
      throw new BadRequestException(
        'Decision must be FORWARD or DECLINE.',
      );
    }

    return this.cancellations.decideRecommendation(
      eventId,

      requestId,

      request.user.id,

      input.decision,

      readNote(input),
    );
  }

  @Patch(
    'cancellation-requests/:requestId/deanship-decision',
  )
  @Roles(AccountRole.DEANSHIP)
  async decideCancellation(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('requestId', ParseUUIDPipe)
    requestId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const input =
      validateObject(
        body,
        ['decision', 'note'],
      );

    if (
      input.decision !== 'APPROVE' &&
      input.decision !== 'DECLINE'
    ) {
      throw new BadRequestException(
        'Decision must be APPROVE or DECLINE.',
      );
    }

    const result =
      await this.cancellations.decideCancellation(
        eventId,

        requestId,

        request.user.id,

        input.decision,

        readNote(input),
      );

    return {
      ...result,

      event:
        serializeCancellationEvent(
          result.event,
        ),
    };
  }

  @Post('cancel')
  @Roles(AccountRole.DEANSHIP)
  async cancelDirectly(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const result =
      await this.cancellations.cancelDirectly(
        eventId,

        request.user.id,

        readReason(body),
      );

    return {
      ...result,

      event:
        serializeCancellationEvent(
          result.event,
        ),
    };
  }
}