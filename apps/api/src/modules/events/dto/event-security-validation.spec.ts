import 'reflect-metadata';
import {
  plainToInstance,
} from 'class-transformer';

import {
  validate,
} from 'class-validator';

import {
  EventApprovalDto,
  EventRejectionDto,
} from './event-approval.dto';

import {
  UpdateEventMeetingLinkDto,
} from './update-event-meeting-link.dto';

import {
  PublicEventQueryDto,
} from './public-event-query.dto';

describe('Sprint 8 - Event request validation', () => {
  const options = {
    whitelist: true,

    forbidNonWhitelisted: true,
  };

  describe('Approval requests', () => {
    it('accepts a valid approval request without a note', async () => {
      const dto =
        plainToInstance(
          EventApprovalDto,
          {
            expectedRevision: 1,

            expectedRound: 1,
          },
        );

      expect(
        await validate(dto, options),
      ).toEqual([]);
    });

    it('rejects a missing expected round', async () => {
      const dto =
        plainToInstance(
          EventApprovalDto,
          {
            expectedRevision: 1,
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects a nonpositive revision', async () => {
      const dto =
        plainToInstance(
          EventApprovalDto,
          {
            expectedRevision: 0,

            expectedRound: 1,
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects a client-supplied reviewer identity', async () => {
      const dto =
        plainToInstance(
          EventApprovalDto,
          {
            expectedRevision: 1,

            expectedRound: 1,

            reviewerAccountId:
              'client-supplied-account',
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects a client-supplied publication status', async () => {
      const dto =
        plainToInstance(
          EventApprovalDto,
          {
            expectedRevision: 1,

            expectedRound: 1,

            status: 'PUBLISHED',
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects a whitespace-only rejection note', async () => {
      const dto =
        plainToInstance(
          EventRejectionDto,
          {
            expectedRevision: 1,

            expectedRound: 1,

            note: '   ',
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects an oversized approval note', async () => {
      const dto =
        plainToInstance(
          EventApprovalDto,
          {
            expectedRevision: 1,

            expectedRound: 1,

            note: 'a'.repeat(2001),
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('normalizes a valid rejection note', async () => {
      const dto =
        plainToInstance(
          EventRejectionDto,
          {
            expectedRevision: 1,

            expectedRound: 1,

            note: '  Correct the schedule.  ',
          },
        );

      expect(
        await validate(dto, options),
      ).toEqual([]);

      expect(dto.note)
        .toBe('Correct the schedule.');
    });
  });

  describe('Meeting-link updates', () => {
    const valid = {
      expectedRevision: 1,

      expectedUpdatedAt:
        '2026-12-04T18:00:00.000Z',

      meetingLink:
        'https://example.com/meeting',
    };

    it('accepts a valid meeting-link request', async () => {
      const dto =
        plainToInstance(
          UpdateEventMeetingLinkDto,

          valid,
        );

      expect(
        await validate(dto, options),
      ).toEqual([]);
    });

    it('accepts null to explicitly clear a meeting link', async () => {
      const dto =
        plainToInstance(
          UpdateEventMeetingLinkDto,
          {
            ...valid,

            meetingLink: null,
          },
        );

      expect(
        await validate(dto, options),
      ).toEqual([]);
    });

    it('rejects a missing meetingLink property', async () => {
      const dto =
        plainToInstance(
          UpdateEventMeetingLinkDto,
          {
            expectedRevision: 1,

            expectedUpdatedAt:
              valid.expectedUpdatedAt,
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects invalid optimistic concurrency timestamps', async () => {
      const dto =
        plainToInstance(
          UpdateEventMeetingLinkDto,
          {
            ...valid,

            expectedUpdatedAt:
              'invalid-date',
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects unrelated published event content changes', async () => {
      const dto =
        plainToInstance(
          UpdateEventMeetingLinkDto,
          {
            ...valid,

            title:
              'Unauthorized title change',
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });
  });

  describe('Public event queries', () => {
    it('transforms valid numeric query parameters', async () => {
      const dto =
        plainToInstance(
          PublicEventQueryDto,
          {
            page: '2',

            limit: '20',

            period: 'upcoming',
          },
        );

      expect(
        await validate(dto, options),
      ).toEqual([]);

      expect(dto.page)
        .toBe(2);

      expect(dto.limit)
        .toBe(20);
    });

    it('rejects an unsupported event category', async () => {
      const dto =
        plainToInstance(
          PublicEventQueryDto,
          {
            category:
              'INVALID_CATEGORY',
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });

    it('rejects a malformed club identifier', async () => {
      const dto =
        plainToInstance(
          PublicEventQueryDto,
          {
            clubId:
              'invalid-uuid',
          },
        );

      expect(
        await validate(dto, options),
      ).not.toHaveLength(0);
    });
  });
});