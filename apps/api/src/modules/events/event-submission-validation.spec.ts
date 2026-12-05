import {
  BadRequestException,
} from '@nestjs/common';

import {
  EventDeliveryMode,
  EventEligibility,
  Prisma,
} from '../../generated/prisma/client';

import {
  assertEventReadyForSubmission,
  EventSubmissionContent,
  getEventSubmissionErrors,
} from './event-submission-validation';

describe('Event submission validation', () => {
  const now =
    new Date('2027-01-01T08:00:00Z');

  const validEvent =
    (): EventSubmissionContent => ({
      title: 'Engineering Workshop',

      description:
        'A practical engineering workshop for university students.',

      startsAt:
        new Date('2027-01-15T10:00:00Z'),

      endsAt:
        new Date('2027-01-15T12:00:00Z'),

      startDate:
        new Date('2027-01-15'),

      endDate:
        new Date('2027-01-15'),

      deliveryMode:
        EventDeliveryMode.IN_PERSON,

      location: 'Engineering Auditorium',

      meetingLink: null,

      registrationOpen: true,

      registrationDeadlineAt:
        new Date('2027-01-14T10:00:00Z'),

      capacity: 50,

      eligibility:
        EventEligibility.ALL_STUDENTS,

      eligibleFacultyIds: [],

      eligibleMajorIds: [],

      isFree: true,

      memberFee:
        new Prisma.Decimal(0),

      nonMemberFee:
        new Prisma.Decimal(0),

      currency: 'ILS',

      issuesCertificate: false,
    });

  const errors = (
    overrides:
      Partial<EventSubmissionContent> = {},
  ) =>
    getEventSubmissionErrors(
      {
        ...validEvent(),

        ...overrides,
      },

      now,
    );

  it('accepts a complete free event', () => {
    expect(errors()).toEqual([]);
  });

  it('rejects an incomplete description', () => {
    expect(
      errors({
        description: 'Too short',
      }),
    ).toContain(
      'Event description must contain at least 20 characters.',
    );
  });

  it('requires an exact start time', () => {
    expect(
      errors({
        startsAt: null,
      }),
    ).toContain(
      'Event start date and time are required.',
    );
  });

  it('rejects an event starting exactly now', () => {
    expect(
      errors({
        startsAt: now,
      }),
    ).toContain(
      'The event must start in the future.',
    );
  });

  it('rejects an event starting in the past', () => {
    expect(
      errors({
        startsAt:
          new Date('2026-12-31T08:00:00Z'),
      }),
    ).toContain(
      'The event must start in the future.',
    );
  });

  it('allows an event without an end time', () => {
    expect(
      errors({
        endsAt: null,

        endDate: null,
      }),
    ).toEqual([]);
  });

  it('rejects an end equal to the start', () => {
    expect(
      errors({
        endsAt:
          validEvent().startsAt,
      }),
    ).toContain(
      'The event end must be after its start.',
    );
  });

  it('requires a physical location', () => {
    expect(
      errors({
        location: null,
      }),
    ).toContain(
      'A physical location is required for in-person events.',
    );
  });

  it('rejects meeting links for physical events', () => {
    expect(
      errors({
        meetingLink:
          'https://example.com/meeting',
      }),
    ).toContain(
      'In-person events cannot have an online meeting link.',
    );
  });

  it('requires an online platform name', () => {
    expect(
      errors({
        deliveryMode:
          EventDeliveryMode.ONLINE,

        location: null,
      }),
    ).toContain(
      'An online platform name is required.',
    );
  });

  it('allows an online event before its meeting link is provided', () => {
    expect(
      errors({
        deliveryMode:
          EventDeliveryMode.ONLINE,

        location: 'Microsoft Teams',

        meetingLink: null,
      }),
    ).toEqual([]);
  });

  it('requires registration for online events', () => {
    expect(
      errors({
        deliveryMode:
          EventDeliveryMode.ONLINE,

        registrationOpen: false,
      }),
    ).toContain(
      'Online events must require registration.',
    );
  });

  it('requires a registration deadline', () => {
    expect(
      errors({
        registrationDeadlineAt: null,
      }),
    ).toContain(
      'A registration deadline is required.',
    );
  });

  it('rejects a deadline equal to the current time', () => {
    expect(
      errors({
        registrationDeadlineAt: now,
      }),
    ).toContain(
      'The registration deadline must be in the future.',
    );
  });

  it('rejects a deadline equal to the event start', () => {
    expect(
      errors({
        registrationDeadlineAt:
          validEvent().startsAt,
      }),
    ).toContain(
      'Registration must close before the event starts.',
    );
  });

  it('allows unlimited registration capacity', () => {
    expect(
      errors({
        capacity: null,
      }),
    ).toEqual([]);
  });

  it('rejects zero registration capacity', () => {
    expect(
      errors({
        capacity: 0,
      }),
    ).toContain(
      'Capacity must be a positive integer or unlimited.',
    );
  });

  it('allows informational events without registration', () => {
    expect(
      errors({
        registrationOpen: false,

        registrationDeadlineAt: null,

        capacity: null,
      }),
    ).toEqual([]);
  });

  it('rejects capacity for informational events', () => {
    expect(
      errors({
        registrationOpen: false,

        registrationDeadlineAt: null,
      }),
    ).toContain(
      'Events without registration cannot have a registration capacity.',
    );
  });

  it('rejects certificate configuration without registration', () => {
    expect(
      errors({
        registrationOpen: false,

        registrationDeadlineAt: null,

        capacity: null,

        issuesCertificate: true,
      }),
    ).toContain(
      'Certificate events must require registration.',
    );
  });

  it('rejects membership restrictions without registration', () => {
    expect(
      errors({
        registrationOpen: false,

        registrationDeadlineAt: null,

        capacity: null,

        eligibility:
          EventEligibility.CLUB_MEMBERS,
      }),
    ).toContain(
      'Events without registration cannot be restricted to club members.',
    );
  });

  it('rejects academic restrictions without registration', () => {
    expect(
      errors({
        registrationOpen: false,

        registrationDeadlineAt: null,

        capacity: null,

        eligibleFacultyIds: [
          'faculty-id',
        ],
      }),
    ).toContain(
      'Events without registration cannot have academic eligibility restrictions.',
    );
  });

  it('rejects nonzero fees for free events', () => {
    expect(
      errors({
        memberFee:
          new Prisma.Decimal(10),
      }),
    ).toContain(
      'Free events must have zero fees.',
    );
  });

  it('accepts paid events with two different fee tiers', () => {
    expect(
      errors({
        isFree: false,

        memberFee:
          new Prisma.Decimal(10),

        nonMemberFee:
          new Prisma.Decimal(20),
      }),
    ).toEqual([]);
  });

  it('accepts free member access with a positive nonmember fee', () => {
    expect(
      errors({
        isFree: false,

        memberFee:
          new Prisma.Decimal(0),

        nonMemberFee:
          new Prisma.Decimal(20),
      }),
    ).toEqual([]);
  });

  it('rejects a member fee higher than the nonmember fee', () => {
    expect(
      errors({
        isFree: false,

        memberFee:
          new Prisma.Decimal(30),

        nonMemberFee:
          new Prisma.Decimal(20),
      }),
    ).toContain(
      'The member fee cannot exceed the nonmember fee.',
    );
  });

  it('accepts a paid members-only event', () => {
    expect(
      errors({
        isFree: false,

        eligibility:
          EventEligibility.CLUB_MEMBERS,

        memberFee:
          new Prisma.Decimal(15),

        nonMemberFee:
          new Prisma.Decimal(0),
      }),
    ).toEqual([]);
  });

  it('rejects nonmember fees for members-only events', () => {
    expect(
      errors({
        isFree: false,

        eligibility:
          EventEligibility.CLUB_MEMBERS,

        memberFee:
          new Prisma.Decimal(15),

        nonMemberFee:
          new Prisma.Decimal(25),
      }),
    ).toContain(
      'Members-only events cannot charge a nonmember fee.',
    );
  });

  it('rejects paid events with both fees zero', () => {
    expect(
      errors({
        isFree: false,
      }),
    ).toContain(
      'Paid events must have at least one positive fee.',
    );
  });

  it('rejects currencies other than ILS', () => {
    expect(
      errors({
        currency: 'USD',
      }),
    ).toContain(
      'Event fees must use ILS.',
    );
  });

  it('accepts academic restrictions for registration-enabled events', () => {
    expect(
      errors({
        eligibleFacultyIds: [
          'faculty-id',
        ],

        eligibleMajorIds: [
          'major-id',
        ],
      }),
    ).toEqual([]);
  });

  it('throws when submission validation fails', () => {
    expect(() =>
      assertEventReadyForSubmission(
        {
          ...validEvent(),

          startsAt: null,
        },

        now,
      ),
    ).toThrow(BadRequestException);
  });

  it('revalidates deadlines at final approval time', () => {
    const approvalTime =
      new Date('2027-01-14T10:00:00Z');

    expect(() =>
      assertEventReadyForSubmission(
        validEvent(),

        approvalTime,
      ),
    ).toThrow(BadRequestException);
  });
});