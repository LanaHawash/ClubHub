import {
  ConflictException,
} from '@nestjs/common';

import {
  EventParticipationType,
} from '../../generated/prisma/client';

import {
  parseAttendanceFinalizationSnapshot,
} from './event-attendance-snapshot';

describe('Attendance finalization snapshot', () => {
  const finalizedAt =
    new Date('2026-12-15T12:00:00Z');

  const participant = {
    registrationId:
      '11111111-1111-4111-8111-111111111111',

    generation: 1,

    eventRevision: 2,

    participationType:
      EventParticipationType.ATTENDEE,

    attendanceId:
      '22222222-2222-4222-8222-222222222222',

    status: 'PRESENT',
  };

  const snapshot = {
    version: 1,
    eventRevision: 2,
    finalizedAt: finalizedAt.toISOString(),
    participants: [participant],
  };

  const parse = (value: unknown) =>
    parseAttendanceFinalizationSnapshot(
      value,
      2,
      finalizedAt,
    );

  it('accepts a valid snapshot', () => {
    expect(parse(snapshot)).toEqual(snapshot);
  });

  it('accepts an empty finalized roster', () => {
    expect(
      parse({
        ...snapshot,
        participants: [],
      }).participants,
    ).toEqual([]);
  });

  it('accepts absent participants without attendance', () => {
    const absent = {
      ...participant,
      attendanceId: null,
      status: 'ABSENT',
    };

    expect(
      parse({
        ...snapshot,
        participants: [absent],
      }).participants[0],
    ).toEqual(absent);
  });

  it('accepts confirmed organizers', () => {
    const organizer = {
      ...participant,
      participationType:
        EventParticipationType.ORGANIZER,
    };

    expect(
      parse({
        ...snapshot,
        participants: [organizer],
      }).participants[0],
    ).toEqual(organizer);
  });

  it('rejects missing snapshots', () => {
    expect(() => parse(null))
      .toThrow(ConflictException);
  });

  it('rejects unknown snapshot versions', () => {
    expect(() =>
      parse({ ...snapshot, version: 2 }),
    ).toThrow(ConflictException);
  });

  it('rejects incorrect event revisions', () => {
    expect(() =>
      parse({ ...snapshot, eventRevision: 3 }),
    ).toThrow(ConflictException);
  });

  it('rejects incorrect finalization timestamps', () => {
    expect(() =>
      parse({
        ...snapshot,
        finalizedAt: '2026-01-01T00:00:00Z',
      }),
    ).toThrow(ConflictException);
  });

  it('rejects duplicate registrations', () => {
    expect(() =>
      parse({
        ...snapshot,
        participants: [
          participant,
          participant,
        ],
      }),
    ).toThrow(ConflictException);
  });

  it('rejects duplicate attendance identities', () => {
    expect(() =>
      parse({
        ...snapshot,
        participants: [
          participant,
          {
            ...participant,
            registrationId:
              '33333333-3333-4333-8333-333333333333',
          },
        ],
      }),
    ).toThrow(ConflictException);
  });

  it.each([
    { registrationId: 'invalid' },
    { generation: 0 },
    { generation: -1 },
    { generation: 1.5 },
    { eventRevision: 3 },
    { participationType: 'UNKNOWN' },
    { status: 'UNKNOWN' },
    { attendanceId: null },
    { attendanceId: 'invalid' },
  ])('rejects invalid participant data: %j', change => {
    expect(() =>
      parse({
        ...snapshot,
        participants: [
          {
            ...participant,
            ...change,
          },
        ],
      }),
    ).toThrow(ConflictException);
  });
});