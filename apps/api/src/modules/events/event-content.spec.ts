import {
  BadRequestException,
} from '@nestjs/common';

import {
  EventCategory,
  EventEligibility,
  EventDeliveryMode,
} from '../../generated/prisma/client';

import {
  EventContentDto,
} from './dto/event-content.dto';

import {
  normalizeEventContent,
} from './event-content';

describe('Event content normalization', () => {
  const validDraft =
    (): EventContentDto => ({
      title: 'Engineering Workshop',

      registrationOpen: false,

      eligibility:
        EventEligibility.ALL_STUDENTS,

      eligibleFacultyIds: [],

      eligibleMajorIds: [],

      isFree: true,

      memberFee: '0',

      nonMemberFee: '0',

      issuesCertificate: false,
    });

  it('allows an incomplete event draft', () => {
    const content = normalizeEventContent(
      validDraft(),
    );

    expect(content.title).toBe(
      'Engineering Workshop',
    );

    expect(content.description).toBe('');

    expect(content.category).toBe(
      EventCategory.OTHER,
    );

    expect(content.startsAt).toBeNull();

    expect(content.startDate).toBeNull();

    expect(content.deliveryMode).toBeNull();
  });

  it('normalizes title and description whitespace', () => {
    const content = normalizeEventContent({
      ...validDraft(),

      title: '  Engineering Workshop  ',

      description: '  Workshop description  ',
    });

    expect(content.title).toBe(
      'Engineering Workshop',
    );

    expect(content.description).toBe(
      'Workshop description',
    );
  });

  it('derives winter local event time', () => {
    const content = normalizeEventContent({
      ...validDraft(),

      startsAt: '2027-01-15T08:00:00Z',
    });

    expect(content.startTime).toBe('10:00');
  });

  it('derives summer local event time', () => {
    const content = normalizeEventContent({
      ...validDraft(),

      startsAt: '2027-07-15T08:00:00Z',
    });

    expect(content.startTime).toBe('11:00');
  });

  it('derives the correct local calendar date', () => {
    const content = normalizeEventContent({
      ...validDraft(),

      startsAt: '2027-01-15T23:00:00Z',
    });

    expect(
      content.startDate?.toISOString(),
    ).toBe('2027-01-16T00:00:00.000Z');
  });

  it('rejects an impossible calendar date', () => {
    expect(() =>
      normalizeEventContent({
        ...validDraft(),

        startsAt: '2027-02-30T10:00:00Z',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects a timestamp without timezone', () => {
    expect(() =>
      normalizeEventContent({
        ...validDraft(),

        startsAt: '2027-01-15T10:00:00',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects an end before the event start', () => {
    expect(() =>
      normalizeEventContent({
        ...validDraft(),

        startsAt: '2027-01-15T12:00:00Z',

        endsAt: '2027-01-15T11:00:00Z',
      }),
    ).toThrow(BadRequestException);
  });

  it('allows an optional date-only end', () => {
    const content = normalizeEventContent({
      ...validDraft(),

      startsAt: '2027-01-15T10:00:00Z',

      endDate: '2027-01-16',
    });

    expect(content.endsAt).toBeNull();

    expect(
      content.endDate?.toISOString(),
    ).toBe('2027-01-16T00:00:00.000Z');
  });

  it('rejects an inconsistent exact end and end date', () => {
    expect(() =>
      normalizeEventContent({
        ...validDraft(),

        startsAt: '2027-01-15T10:00:00Z',

        endsAt: '2027-01-15T12:00:00Z',

        endDate: '2027-01-16',
      }),
    ).toThrow(BadRequestException);
  });

  it('preserves exact monetary values', () => {
    const content = normalizeEventContent({
      ...validDraft(),

      isFree: false,

      memberFee: '10.50',

      nonMemberFee: '20.75',
    });

    expect(
      content.memberFee.toFixed(2),
    ).toBe('10.50');

    expect(
      content.nonMemberFee.toFixed(2),
    ).toBe('20.75');
  });

  it('accepts an HTTPS meeting link', () => {
    const content = normalizeEventContent({
      ...validDraft(),

      deliveryMode:
        EventDeliveryMode.ONLINE,

      meetingLink:
        'https://example.com/meeting',
    });

    expect(content.meetingLink).toBe(
      'https://example.com/meeting',
    );
  });

  it('rejects unsafe meeting links', () => {
    expect(() =>
      normalizeEventContent({
        ...validDraft(),

        meetingLink: 'javascript:alert(1)',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects embedded URL credentials', () => {
    expect(() =>
      normalizeEventContent({
        ...validDraft(),

        meetingLink:
          'https://user:password@example.com/meeting',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects data URLs for cover images', () => {
    expect(() =>
      normalizeEventContent({
        ...validDraft(),

        imageUrl:
          'data:image/png;base64,invalid',
      }),
    ).toThrow(BadRequestException);
  });
  

it('accepts a valid uploaded event image URL', () => {
  const url =
    '/api/events/images/12345678-1234-4234-8234-123456789abc.png';

  const content = normalizeEventContent({
    ...validDraft(),

    imageUrl: url,
  });

  expect(content.imageUrl).toBe(url);
});

it('accepts an external HTTPS event image', () => {
  const url =
    'https://example.com/event-cover.jpg';

  const content = normalizeEventContent({
    ...validDraft(),

    imageUrl: url,
  });

  expect(content.imageUrl).toBe(url);
});

it('rejects malformed uploaded image filenames', () => {
  expect(() =>
    normalizeEventContent({
      ...validDraft(),

      imageUrl:
        '/api/events/images/invalid.png',
    }),
  ).toThrow(BadRequestException);
});

it('rejects unsupported uploaded image formats', () => {
  expect(() =>
    normalizeEventContent({
      ...validDraft(),

      imageUrl:
        '/api/events/images/12345678-1234-4234-8234-123456789abc.svg',
    }),
  ).toThrow(BadRequestException);
});

it('rejects image directory traversal', () => {
  expect(() =>
    normalizeEventContent({
      ...validDraft(),

      imageUrl:
        '/api/events/images/../../private.png',
    }),
  ).toThrow(BadRequestException);
});

it('rejects insecure external image URLs', () => {
  expect(() =>
    normalizeEventContent({
      ...validDraft(),

      imageUrl:
        'http://example.com/image.png',
    }),
  ).toThrow(BadRequestException);
});});