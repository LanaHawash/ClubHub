import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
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
  EventMaterialRevisionDto,
} from './dto/event-material-revision.dto';

import {
  EventRevisionsService,
} from './event-revisions.service';

function validateBody(
  body: unknown,

  allowedKeys: string[],
): Record<string, unknown> {
  if (
    body === null ||

    typeof body !== 'object' ||

    Array.isArray(body)
  ) {
    throw new BadRequestException(
      'Invalid material revision request body.',
    );
  }

  const input =
    body as Record<string, unknown>;

  if (
    Object.keys(input).some(
      key =>
        !allowedKeys.includes(key),
    )
  ) {
    throw new BadRequestException(
      'Unsupported material revision request field.',
    );
  }

  return input;
}

function readNote(
  input: Record<string, unknown>,
): string | undefined {
  if (
    input.note === undefined
  ) {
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

@Controller('events/:id/revisions')
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
export class EventRevisionsController {
  constructor(
    private readonly revisions:
      EventRevisionsService,
  ) {}

  @Post()
  @Roles(AccountRole.STUDENT)
  createDraft(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: EventMaterialRevisionDto,
  ) {
    return this.revisions.createDraft(
      eventId,

      request.user.id,

      dto,
    );
  }

  @Put(':revisionId')
  @Roles(AccountRole.STUDENT)
  updateDraft(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('revisionId', ParseUUIDPipe)
    revisionId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    dto: EventMaterialRevisionDto,
  ) {
    return this.revisions.updateDraft(
      eventId,

      revisionId,

      request.user.id,

      dto,
    );
  }


  @Get()
@Roles(
  AccountRole.STUDENT,

  AccountRole.SUPERVISOR,

  AccountRole.DEANSHIP,
)
findRevisions(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Req()
  request: AuthenticatedRequest,

  @Query('page')
  page?: string,

  @Query('limit')
  limit?: string,
) {
  if (
    (
      page !== undefined &&

      (
        typeof page !== 'string' ||

        !/^[1-9]\d*$/.test(page)
      )
    ) ||

    (
      limit !== undefined &&

      (
        typeof limit !== 'string' ||

        !/^[1-9]\d*$/.test(limit)
      )
    )
  ) {
    throw new BadRequestException(
      'Invalid revision pagination.',
    );
  }

  return this.revisions.findRevisions(
    eventId,

    request.user.id,

    false,

    page === undefined
      ? 1
      : Number(page),

    limit === undefined
      ? 20
      : Number(limit),
  );
}

@Get('active')
@Roles(
  AccountRole.STUDENT,

  AccountRole.SUPERVISOR,

  AccountRole.DEANSHIP,
)
    findActiveRevision(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Req()
    request: AuthenticatedRequest,
    ) {
    return this.revisions.findRevisions(
        eventId,

        request.user.id,

        true,
    );
    }
  @Get(':revisionId')
  @Roles(
    AccountRole.STUDENT,

    AccountRole.SUPERVISOR,

    AccountRole.DEANSHIP,
  )
  findRevision(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('revisionId', ParseUUIDPipe)
    revisionId: string,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.revisions.findRevision(
      eventId,

      revisionId,

      request.user.id,
    );
  }

  @Patch(':revisionId/submit')
  @Roles(AccountRole.STUDENT)
  submitRevision(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('revisionId', ParseUUIDPipe)
    revisionId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    validateBody(
      body,

      [],
    );

    return this.revisions.submitRevision(
      eventId,

      revisionId,

      request.user.id,
    );
  }

  @Patch(
    ':revisionId/clubs/:clubId/decision',
  )
  @Roles(AccountRole.STUDENT)
  decideCollaboration(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('revisionId', ParseUUIDPipe)
    revisionId: string,

    @Param('clubId', ParseUUIDPipe)
    clubId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const input =
      validateBody(
        body,

        ['decision', 'note'],
      );

    if (
      input.decision !== 'ACCEPT' &&

      input.decision !== 'DECLINE'
    ) {
      throw new BadRequestException(
        'Decision must be ACCEPT or DECLINE.',
      );
    }

    return this.revisions.decideCollaboration(
      eventId,

      revisionId,

      clubId,

      request.user.id,

      input.decision,

      readNote(input),
    );
  }

  @Patch(':revisionId/withdraw')
@Roles(AccountRole.STUDENT)
withdrawRevision(
  @Param('id', ParseUUIDPipe)
  eventId: string,

  @Param('revisionId', ParseUUIDPipe)
  revisionId: string,

  @Req()
  request: AuthenticatedRequest,

  @Body()
  body: unknown,
) {
  validateBody(
    body,

    [],
  );

  return this.revisions.withdrawRevision(
    eventId,

    revisionId,

    request.user.id,
  );
}

  @Patch(':revisionId/approve')
  @Roles(
    AccountRole.SUPERVISOR,

    AccountRole.DEANSHIP,
  )
  approveRevision(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('revisionId', ParseUUIDPipe)
    revisionId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const input =
      validateBody(
        body,

        ['note'],
      );

    return this.revisions.decideRevision(
      eventId,

      revisionId,

      request.user.id,

      'APPROVE',

      readNote(input),
    );
  }

  @Patch(':revisionId/reject')
  @Roles(
    AccountRole.SUPERVISOR,

    AccountRole.DEANSHIP,
  )
  rejectRevision(
    @Param('id', ParseUUIDPipe)
    eventId: string,

    @Param('revisionId', ParseUUIDPipe)
    revisionId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const input =
      validateBody(
        body,

        ['note'],
      );

    return this.revisions.decideRevision(
      eventId,

      revisionId,

      request.user.id,

      'REJECT',

      readNote(input),
    );
  }
}