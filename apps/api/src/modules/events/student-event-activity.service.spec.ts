import { randomUUID } from 'node:crypto';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { PrismaService } from '../../shared/prisma/prisma.service';
import { buildCertificateSnapshot } from '../../shared/events/event-certificate-snapshot';
import { StudentEventActivityQueryDto as Query } from './dto/student-event-activity-query.dto';
import { StudentEventActivityService } from './student-event-activity.service';

const accountId = randomUUID();
const studentId = randomUUID();
const eventId = randomUUID();
const id = randomUUID();
const markedAt = new Date('2026-01-10T10:00:00Z');
const finalizedAt = new Date('2026-01-10T13:00:00Z');
const club = { id: randomUUID(), name: 'Science' };
const record = {
  id: randomUUID(), registrationId: id, generation: 2, eventRevision: 3,
  participationType: 'ATTENDEE' as const, status: 'PRESENT', method: 'MANUAL', markedAt,
};
const event = {
  id: eventId, revision: 3, title: 'Participation', category: 'TALK', club,
  startsAt: new Date('2026-01-10T09:00:00Z'), endsAt: new Date('2026-01-10T12:00:00Z'),
  startDate: null, endDate: null, status: 'PUBLISHED', deliveryMode: 'ONLINE',
  issuesCertificate: true, registrationOpen: true, legacyHistorical: false, cancelledAt: null,
  attendanceFinalizedAt: null, attendanceFinalizationSnapshot: null, certificatesIssuedAt: null,
  eventRevisions: [],
};
function registration(fields: object = {}, changes: object = {}) {
  return {
    id, accountId, eventId, generation: 2, registeredRevision: 2,
    registeredAt: new Date('2026-01-01T12:00:00Z'), confirmedAt: markedAt,
    participationType: 'ATTENDEE', status: 'CONFIRMED', cancelledAt: null, endReason: null,
    certificate: null, history: [], attendanceRecords: [], withdrawalRequests: [],
    ...fields, event: { ...event, ...changes },
  };
}

function frozen(status: 'PRESENT' | 'ABSENT' = 'PRESENT') {
  return {
    attendanceFinalizedAt: finalizedAt,
    attendanceFinalizationSnapshot: {
      version: 1, finalizedAt: finalizedAt.toISOString(), eventRevision: 3,
      participants: [{
        registrationId: id, attendanceId: record.id, generation: 2,
        eventRevision: 3, participationType: 'ATTENDEE', status,
      }],
    },
  };
}

function subject(row?: object) {
  const findMany = jest.fn(async (_args: unknown) => row ? [row] : []);
  const tx = {
    account: { findUnique: async () => ({
      role: 'STUDENT', status: 'ACTIVE', universityStudentId: studentId,
    }) },
    $queryRaw: async () => [{ total: row ? 1n : 0n, ids: row ? [id] : [] }],
    eventRegistration: { findMany },
  };
  const prisma = {
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) => work(tx)),
  };
  const service = new StudentEventActivityService(prisma as unknown as PrismaService);
  const read = (query: Query = {}) => service.getOwnActivity(accountId, query);
 return {
  read,
  findMany,
  transaction: prisma.$transaction,
  readCvSources: () =>
    service.getOwnVerifiedAttendanceSources(accountId),
};
}

async function item(row: object) {
  const result = await subject(row).read();
  expect(result.items).toHaveLength(1);
  return result.items[0];
}

describe('Student event activity projection', () => {
  it('U01 defaults to the first 20 results', async () => {
    expect(await subject().read()).toEqual({
      items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  const invalid: [string, object][] = [
    ['U02 page zero', { page: 0 }],
    ['U03 excessive page', { page: 1_000_001 }],
    ['U04 limit zero', { limit: 0 }],
    ['U05 excessive limit', { limit: 101 }],
    ['U06 invalid format', { from: '17/12/2026' }],
    ['U07 impossible date', { to: '2026-02-29' }],
    ['U08 inverted range', { from: '2026-01-02', to: '2026-01-01' }],
    ['U10 unknown category', { category: 'MEMBERSHIP' }],
  ];
  it.each(invalid)('rejects %s before entering a transaction', async (_, query) => {
    const { read, transaction } = subject();
    await expect(read(query as Query)).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('U09 accepts the same valid leap day on both sides', async () => {
    const { read, transaction } = subject();
    await expect(read({ from: '2024-02-29', to: '2024-02-29' })).resolves.toMatchObject({ items: [] });
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  const transform = (input: object) => new ValidationPipe({
    transform: true, whitelist: true, forbidNonWhitelisted: true,
  }).transform(input, { type: 'query', metatype: Query });

  it.each([
    { page: '1e2' }, { page: '0x10' }, { page: '1.5' }, { page: ['1', '2'] },
    { limit: ['10', '20'] }, { category: ['TALK', 'SOCIAL'] },
    { from: ['2026-01-01', '2026-01-02'] }, { studentId }, { accountId },
  ])('rejects ambiguous or non-public query %j', async input => {
    await expect(transform(input)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('transforms ordinary decimal strings at the upper bounds', async () => {
    await expect(transform({ page: '1000000', limit: '100' }))
      .resolves.toMatchObject({ page: 1_000_000, limit: 100 });
  });

  it('U11 excludes attendance for noncertificate events', async () => {
    expect((await item(registration({}, { issuesCertificate: false }))).attendance.state)
      .toBe('NOT_APPLICABLE');
  });

  it('U12 leaves eligible unmarked participants unrecorded', async () => {
    expect((await item(registration())).attendance).toMatchObject({
      state: 'NOT_RECORDED', finalized: false, markedAt: null,
    });
  });

  it('U13 preserves organizer role independently of presence', async () => {
    expect((await item(registration({ participationType: 'ORGANIZER' }))).attendance)
      .toMatchObject({ participationType: 'ORGANIZER', state: 'NOT_RECORDED' });
  });

  it.each([{ generation: 1 }, { eventRevision: 2 }, { participationType: 'ORGANIZER' }])(
    'U14 refuses to transfer presence across %j', async stale => {
      const result = await item(registration({ attendanceRecords: [{ ...record, ...stale }] }));
      expect(result.attendance).toMatchObject({ state: 'NOT_RECORDED', markedAt: null });
    },
  );

  it('U15 distinguishes frozen identity from the current generation and role', async () => {
    const result = await item(registration({
      generation: 3, participationType: 'ORGANIZER', attendanceRecords: [record],
    }, frozen()));
    expect(result.registration).toMatchObject({ generation: 3, participationType: 'ORGANIZER' });
    expect(result.attendance).toMatchObject({
      generation: 2, participationType: 'ATTENDEE', eventRevision: 3, state: 'PRESENT', finalized: true,
    });
  });

  it('U16 projects corrected manual attendance as frozen absence', async () => {
    const result = await item(registration({
      attendanceRecords: [{ ...record, status: 'NOT_RECORDED' }],
    }, frozen('ABSENT')));
    expect(result.attendance).toMatchObject({ state: 'ABSENT', finalized: true, markedAt: null });
  });

  const history = { generation: 1, revision: 1, occurredAt: markedAt, kind: 'CREATED' };

  it('U17 never fills missing historical values from the current row', async () => {
    const result = await item(registration({ history: [{ ...history, snapshot: {} }] }));
    expect(result.history).toEqual([{
      ...history, occurredAt: markedAt.toISOString(), status: null, participationType: null,
      registeredRevision: null, registeredAt: null, confirmedAt: null, cancelledAt: null, endReason: null,
    }]);
    expect(result.historicalEvents).toEqual([]);
  });

  it('U18 rejects historical ownership contradictions', async () => {
    const row = registration({ history: [{ ...history, snapshot: { accountId: randomUUID() } }] });
    await expect(subject(row).read()).rejects.toMatchObject({
      status: 409, response: { code: 'EVENT_ACTIVITY_INCONSISTENT' },
    });
  });

  it('U19 scopes hydration to the owner and only applied revisions', async () => {
    const { read, findMany } = subject(registration());
    await read();
    expect(findMany.mock.calls[0][0]).toMatchObject({
      where: { accountId, id: { in: [id] } },
      select: { event: { select: { eventRevisions: { where: { state: 'APPLIED' } } } } },
    });
  });

  it('U20 rejects a certificate from a different generation than the frozen evidence', async () => {
    const certificate = {
      id: randomUUID(), registrationId: id, generation: 1, attendanceId: record.id,
      issuedAt: finalizedAt, certificateNumber: 'CH-QA', templateVersion: 'clubhub-certificate-v1',
    };
    const snapshot = buildCertificateSnapshot({
      ...certificate, recipientAccountId: accountId, recipientStudentId: studentId,
      recipientName: 'Student', eventId, eventTitle: event.title, eventCategory: event.category,
      eventRevision: 3, participationType: 'ATTENDEE', attendanceMarkedAt: markedAt,
      startsAt: event.startsAt, endsAt: event.endsAt, startDate: null, endDate: null,
      primaryClub: club, collaboratingClubs: [],
    });
    const row = registration({ certificate: { ...certificate, snapshot }, attendanceRecords: [record] },
      { ...frozen(), certificatesIssuedAt: finalizedAt });
    await expect(subject(row).read()).rejects.toMatchObject({
      status: 409, response: { code: 'EVENT_ACTIVITY_INCONSISTENT' },
    });
  });
});
describe('Historical CV event descriptions', () => {
  const description =
    'Original verified workshop description';

  function historicalRegistration(
    secondDescription: string | undefined,
    conflictingTitle = false,
  ) {
    const publishedAt =
      new Date('2026-01-01T10:00:00Z');

    const decidedAt =
      new Date('2026-01-01T09:00:00Z');

    const snapshot = {
      eventId,
      revision: 3,
      title: event.title,
      category: event.category,
      description,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      startDate: null,
      endDate: null,
    };

    const secondSnapshot = {
      ...snapshot,
      title: conflictingTitle
        ? 'Conflicting historical title'
        : snapshot.title,
      description: secondDescription,
    };

    const approvals = [
      {
        round: 1,
        proposalSnapshot: snapshot,
      },
      {
        round: 2,
        proposalSnapshot: secondSnapshot,
      },
    ].flatMap(round =>
      ['DEANSHIP', 'SUPERVISOR'].map(
        reviewerType => ({
          ...round,
          reviewerType,
          revision: 3,
          status: 'APPROVED',
          decidedAt,
          supersededAt: null,
        }),
      ),
    );

    return registration(
      {
        registeredRevision: 3,
        attendanceRecords: [record],
      },
      {
        ...frozen(),
        revision: 4,
        publishedAt,
        title: 'Updated event title',
        description: 'Updated live description',
        approvals,
        eventRevisions: [
          {
            baseRevision: 3,
            proposedRevision: 4,
            snapshot: {
              ...snapshot,
              revision: 4,
              title: 'Updated event title',
            },
          },
        ],
      },
    );
  }

  it('preserves a consistent historical description', async () => {
    const sources = await subject(
      historicalRegistration(description),
    ).readCvSources();

    expect(sources).toHaveLength(1);

    expect(sources[0]).toMatchObject({
      sourceId: record.id,
      registrationId: id,
      eventTitle: event.title,
      eventDescription: description,
    });
  });

  it('retains attendance when a historical description is missing', async () => {
    const sources = await subject(
      historicalRegistration(undefined),
    ).readCvSources();

    expect(sources).toHaveLength(1);

    expect(sources[0]).toMatchObject({
      sourceId: record.id,
      eventTitle: event.title,
      eventDescription: null,
    });
  });

  it('retains attendance when historical descriptions conflict', async () => {
    const sources = await subject(
      historicalRegistration(
        'Different historical description',
      ),
    ).readCvSources();

    expect(sources).toHaveLength(1);

    expect(sources[0]).toMatchObject({
      sourceId: record.id,
      eventTitle: event.title,
      eventDescription: null,
    });
  });

  it('still rejects conflicting authoritative historical information', async () => {
    const sources = await subject(
      historicalRegistration(description, true),
    ).readCvSources();

    expect(sources).toEqual([]);
  });

  it('does not expose descriptions in the existing activity response', async () => {
  const row = historicalRegistration(description);

  const result = await item({
    ...row,
    attendanceRecords: [],
    event: {
      ...row.event,
      attendanceFinalizedAt: null,
      attendanceFinalizationSnapshot: null,
    },
  });

  expect(result.historicalEvents).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        revision: 3,
        title: event.title,
      }),
    ]),
  );

  for (const historical of result.historicalEvents) {
    expect(historical).not.toHaveProperty(
      'description',
    );
  }
});
});
