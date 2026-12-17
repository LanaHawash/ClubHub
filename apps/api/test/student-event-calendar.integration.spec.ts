import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { certificateActors, openCertificateApp, type Actors } from './helpers/certificate-workflow';
import { assertConnectedTestDatabase, assertSafeTestDatabaseUrl } from './helpers/test-database-safety';
import type { StudentEventActivityResponseDto as Page } from '../src/modules/events/dto/student-event-activity-response.dto';
import { EventCategory, Prisma } from '../src/generated/prisma/client';
import { StudentEventActivityService } from '../src/modules/events/student-event-activity.service';
import { resolveEventExpenseConclusion } from '../src/shared/events/event-expense-conclusion';

jest.setTimeout(90_000);

describe('T13 student calendar on PostgreSQL', () => {
  let app: INestApplication;
  let f: Actors;
  const path = '/students/me/activity';

  beforeAll(async () => {
    assertSafeTestDatabaseUrl();
    app = await openCertificateApp();
    await assertConnectedTestDatabase(app.get(PrismaService));
  });

  beforeEach(async () => { f = await certificateActors(app); });
  afterEach(() => { jest.restoreAllMocks(); });

  const winter = '2026-12-17';
  const summer = '2026-07-01';
  const day = (date: string) => ({ from: date, to: date });
  const date = (value?: string) => value ? new Date(value) : null;
  const ids = (page: Page) => page.items.map(item => item.event.id);

  async function calendar(query: Record<string, string | number> = {}): Promise<Page> {
    const result = await f.get(path).query(query).expect(200)
      .expect('Cache-Control', 'private, no-store').expect('Pragma', 'no-cache');
    return result.body;
  }

  // Deliberate calendar fixtures: publication cannot create these exact past,
  // legacy, nullable, or contradictory combinations. Reset all four columns.
  async function schedule(start?: string, end?: string, first?: string, last?: string,
    category: EventCategory = 'WORKSHOP') {
    const { id } = await f.fixture();
    return f.prisma.event.update({
      where: { id },
      data: {
        category, startsAt: date(start), endsAt: date(end), startDate: date(first), endDate: date(last),
        ...(!start ? { legacyHistorical: true, registrationOpen: false, issuesCertificate: false } : {}),
      },
    });
  }

  it('C01 returns every schema category including the less common event types', async () => {
    const categories = Object.values(EventCategory);
    for (const category of categories) {
      await schedule('2026-12-17T08:00:00Z', undefined, undefined, undefined, category);
    }
    const result = await calendar({ ...day(winter), limit: 100 });
    expect(result.items.map(row => row.event.category).sort()).toEqual([...categories].sort());
    expect(result.pagination.total).toBe(categories.length);
  });

  it('C02 combines category, owner, range and pagination before counting', async () => {
    const talk = await schedule('2026-12-17T09:00:00Z', undefined, undefined, undefined, 'TALK');
    await schedule('2026-12-17T10:00:00Z');
    await schedule('2026-12-18T09:00:00Z', undefined, undefined, undefined, 'TALK');
    const foreign = await certificateActors(app);
    const other = await foreign.fixture();
    await f.prisma.event.update({ where: { id: other.id }, data: {
      category: 'TALK', startsAt: new Date('2026-12-17T11:00:00Z'), endsAt: new Date('2026-12-17T12:00:00Z'),
    } });
    const result = await calendar({ ...day(winter), category: 'TALK', limit: 1 });
    expect(ids(result)).toEqual([talk.id]);
    expect(result.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
  });

  it('C03 rejects invalid category', async () => {
    await f.get(path + '?category=MEMBERSHIP').expect(400);
  });

  // Independent UTC bounds, including the 23-hour and 25-hour Hebron days.
  it.each([
    ['C04 winter', winter, '2026-12-16T22:00:00Z', '2026-12-17T22:00:00Z'],
    ['C05 summer', summer, '2026-06-30T21:00:00Z', '2026-07-01T21:00:00Z'],
    ['DST spring', '2024-04-20', '2024-04-19T22:00:00Z', '2024-04-20T21:00:00Z'],
    ['DST autumn', '2024-10-26', '2024-10-25T21:00:00Z', '2024-10-26T22:00:00Z'],
  ])('%s uses local midnights for %s', async (_, local, lower, upper) => {
    const before = (instant: string) => new Date(Date.parse(instant) - 1).toISOString();
    await schedule(before(lower));
    const first = await schedule(lower);
    const last = await schedule(before(upper));
    await schedule(upper);
    expect(ids(await calendar(day(local)))).toEqual([last.id, first.id]);
  });

  const intervals: [string, string, string | undefined, boolean][] = [
    ['C06 -1 ms', '2026-12-16T21:59:59.999Z', undefined, false],
    ['C07 exact lower', '2026-12-16T22:00:00Z', undefined, true],
    ['C08 exclusive upper', '2026-12-17T22:00:00Z', undefined, false],
    ['C09 ends at lower', '2026-12-15T08:00:00Z', '2026-12-16T22:00:00Z', false],
    ['C10 begins earlier', '2026-12-14T08:00:00Z', '2026-12-17T09:00:00Z', true],
    ['C11 ends later', '2026-12-17T19:00:00Z', '2026-12-21T09:00:00Z', true],
    ['C12 encloses range', '2026-12-01T08:00:00Z', '2027-01-05T09:00:00Z', true],
  ];
  it.each(intervals)('%s uses half-open overlap', async (_, start, end, included) => {
    const event = await schedule(start, end);
    const result = await calendar(day(winter));
    expect(ids(result)).toEqual(included ? [event.id] : []);
    expect(result.pagination.total).toBe(included ? 1 : 0);
  });

  it('C13 exact end overrides a later calendar end', async () => {
    const event = await schedule('2026-12-16T10:00:00Z', '2026-12-16T11:00:00Z', '2026-12-16', winter);
    expect(ids(await calendar(day(winter)))).toEqual([]);
    expect((await calendar()).items[0].event).toMatchObject({
      id: event.id, effectiveEndAt: '2026-12-16T11:00:00.000Z',
    });
  });

  it('C14 includes the last calendar day when endsAt is null', async () => {
    const event = await schedule('2026-12-15T10:00:00Z', undefined, '2026-12-15', winter);
    expect((await calendar(day(winter))).items[0].event).toMatchObject({
      id: event.id, endsAt: null, endDate: winter, effectiveEndAt: '2026-12-17T22:00:00.000Z',
    });
    expect(ids(await calendar(day('2026-12-18')))).toEqual([]);
  });

  it('C15 treats start-only as a point without inventing a duration', async () => {
    const start = '2026-12-17T21:59:59.999Z';
    await schedule(start);
    expect((await calendar(day(winter))).items[0].event.effectiveEndAt).toBe(start);
    expect(ids(await calendar({ from: '2026-12-18' }))).toEqual([]);
  });

  it('C16 preserves date-only legacy schedules without manufacturing exact starts', async () => {
    await schedule(undefined, undefined, '2026-12-15', winter);
    expect((await calendar(day(winter))).items[0].event).toMatchObject({
      startsAt: null, endsAt: null, startDate: '2026-12-15', endDate: winter,
      effectiveEndAt: '2026-12-17T22:00:00.000Z',
    });
    expect(ids(await calendar(day('2026-12-14')))).toEqual([]);
  });

  it('C17 keeps undated history last but out of either open-ended calendar range', async () => {
    const missing = await schedule();
    const dated = await schedule('2026-12-17T01:00:00Z');
    const all = await calendar();
    expect(ids(all)).toEqual([dated.id, missing.id]);
    expect(all.items[1].event.effectiveEndAt).toBeNull();
    expect(ids(await calendar({ from: winter }))).toEqual([dated.id]);
    expect(ids(await calendar({ to: winter }))).toEqual([dated.id]);
  });

  it('C18 excludes reversed intervals and unknown beginnings without erasing history', async () => {
    await schedule('2026-12-17T12:00:00Z', '2026-12-17T11:00:00Z');
    await schedule(undefined, '2026-12-17T10:00:00Z');
    await schedule(undefined, undefined, '2026-12-19', winter);
    expect(ids(await calendar(day(winter)))).toEqual([]);
    expect((await calendar()).pagination.total).toBe(3);
  });

  async function ties() {
    const result: string[] = [];
    for (let i = 0; i < 5; i++) result.push((await schedule('2026-12-17T08:00:00Z')).id);
    return result.sort();
  }

  it('C19 orders equal starts by ascending event UUID', async () => {
    const expected = await ties();
    expect(ids(await calendar())).toEqual(expected);
  });

  it('C20 returns each event exactly once over stable pages', async () => {
    const expected = await ties();
    const combined: string[] = [];
    for (const page of [1, 2, 3]) {
      const result = await calendar({ page, limit: 2, ...day(winter) });
      expect(result.pagination).toEqual({ page, limit: 2, total: 5, totalPages: 3 });
      combined.push(...ids(result));
    }
    expect(combined).toEqual(expected);
    expect(ids(await calendar({ page: 2, limit: 2 }))).toEqual(expected.slice(2, 4));
  });

  it('C21 returns the matching total beyond the final page', async () => {
    await schedule('2026-12-17T08:00:00Z');
    expect(await calendar({ page: 3, limit: 1 })).toEqual({
      items: [], pagination: { page: 3, limit: 1, total: 1, totalPages: 1 },
    });
  });

  it('C22 agrees with the expense conclusion helper for every fallback and independent membership', async () => {
    const events = [
      await schedule('2026-12-16T09:00:00Z', '2026-12-17T11:00:00Z'),
      await schedule('2026-12-15T10:00:00Z', undefined, '2026-12-15', winter),
      await schedule('2026-12-17T07:00:00Z'),
      await schedule(undefined, undefined, winter),
      await schedule(undefined, undefined, '2026-12-16'),
      await schedule(),
    ];
    const result = await calendar();
    for (const event of events) {
      const end = await resolveEventExpenseConclusion(f.prisma, event);
      expect(result.items.find(i => i.event.id === event.id)!.event.effectiveEndAt)
        .toBe(end?.toISOString() ?? null);
    }
    expect(ids(await calendar(day(winter))).sort()).toEqual(events.slice(0, 4).map(x => x.id).sort());
  });

  it('filters open-ended ranges independently and retains spanning events', async () => {
    const before = await schedule('2026-12-14T07:00:00Z');
    const spanning = await schedule('2026-12-15T07:00:00Z', '2026-12-18T07:00:00Z');
    const after = await schedule('2026-12-19T07:00:00Z');
    expect(ids(await calendar({ from: winter }))).toEqual([after.id, spanning.id]);
    expect(ids(await calendar({ to: winter }))).toEqual([spanning.id, before.id]);
  });

  it('uses Hebron boundaries on a transaction-local non-UTC PostgreSQL session', async () => {
    const exact = await schedule('2026-12-16T22:01:00Z');
    const local = await schedule(undefined, undefined, winter);
    await schedule('2026-12-16T21:59:59Z');
    // Pin SET LOCAL and the service queries to the same connection. No pool-wide change.
    const scoped = {
      $transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
        return f.prisma.$transaction(async tx => {
          await tx.$executeRaw`SET LOCAL TIME ZONE 'America/Los_Angeles'`;
          const [session] = await tx.$queryRaw<{ zone: string }[]>`SELECT current_setting('TimeZone') AS zone`;
          expect(session.zone).toBe('America/Los_Angeles');
          return work(tx);
        }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
      },
    };
    const result = await new StudentEventActivityService(scoped as unknown as PrismaService)
      .getOwnActivity(f.students[0], day(winter));
    expect(ids(result)).toEqual([exact.id, local.id]);
    expect(result.items[1].event.effectiveEndAt).toBe('2026-12-17T22:00:00.000Z');
  });
});
