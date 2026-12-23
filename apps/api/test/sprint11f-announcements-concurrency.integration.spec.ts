import { randomUUID } from 'node:crypto';
import { Prisma } from '../src/generated/prisma/client';
import { AnnouncementAudience } from '../src/modules/announcements/announcement-audience.service';
import { announcementSuite } from './helpers/announcements';
const setup = announcementSuite();
type Tx = Prisma.TransactionClient;
type Job = () => Promise<unknown>;
afterEach(() => jest.restoreAllMocks());

// Count only waiters downstream of our lock, including tuple-lock queues.
async function waitForQueue(tx: Tx, n: number) {
  const end = Date.now() + 3000;
  do {
    const [row] = await tx.$queryRaw<{ n: number }[]>`
WITH RECURSIVE chain(pid) AS (
 SELECT pg_backend_pid()
 UNION SELECT a.pid FROM pg_stat_activity a JOIN chain c ON c.pid=ANY(pg_blocking_pids(a.pid))
 WHERE a.datname=current_database()
)
SELECT (count(*)-1)::int n FROM chain`;
    if (row.n >= n) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
    await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
  } while (Date.now() < end);
  throw new Error('Expected lock queue length ' + n);
}
async function barrier(
  lock: (tx: Tx) => Promise<unknown>,
  jobs: Job[],
  during?: (tx: Tx) => Promise<void>,
) {
  let pending!: Promise<PromiseSettledResult<unknown>[]>;
  try {
    await setup().db.$transaction(
      async (tx) => {
        await lock(tx);
        pending = Promise.allSettled(jobs.map((job) => job()));
        await waitForQueue(tx, jobs.length);
        await during?.(tx);
      },
      { timeout: 10000 },
    );
  } finally {
    await pending;
  }
  return (await pending).map((r) => {
    if (r.status === 'fulfilled') return 200;
    if (![401, 403, 404, 409].includes(r.reason.status)) throw r.reason;
    return r.reason.status as number;
  });
}
const hold = (id: string) => (tx: Tx) =>
  tx.$queryRaw`SELECT id FROM "Announcement" WHERE id=${id}::uuid FOR UPDATE`;
const pairs = [
  'publish publish',
  'publish update',
  'publish delete',
  'update update',
  'update delete',
  'withdraw withdraw',
  'withdraw replace',
  'replace replace',
  'delete publish',
];
it.each(pairs)('K serialized outcome for %s', async (pair) => {
  const f = setup(),
    { service: s, dean: a, b } = f;
  const targeted = {
    targetAll: false,
    facultyIds: [f.faculty.id],
    majorIds: [f.major.id],
  };
  const root =
    pair.startsWith('withdraw') ||
    pair.includes('replace replace') ||
    pair === 'delete publish'
      ? await f.publish(targeted)
      : await f.create(targeted);
  if (pair === 'replace replace' || pair === 'delete publish')
    await s.withdraw(a.id, root.id);
  const id =
    pair === 'delete publish'
      ? (await s.createRepublication(a.id, root.id)).id
      : root.id;
  const job =
    (op: string, user: string): Job =>
    () => {
      switch (op) {
        case 'publish':
          return s.publish(user, id);
        case 'delete':
          return s.deleteDraft(user, id);
        case 'withdraw':
          return s.withdraw(user, id);
        case 'replace':
          return s.createRepublication(user, id);
        case 'update':
          return s.updateDraft(user, id, {
            title: user,
            facultyIds: user === a.id ? [f.faculty.id] : [],
            majorIds: user === b.id ? [f.major.id] : [],
          });
        default:
          throw Error(op);
      }
    };
  const [x, y] = pair.split(' ');
  const [left, right] = await barrier(hold(id), [job(x, a.id), job(y, b.id)]);
  const rows = await f.snapshot(),
    row = rows.find((r) => r.id === id);
  for (const table of [
    'AnnouncementMajorTarget',
    'AnnouncementFacultyTarget',
  ]) {
    expect(
      await f.db.$queryRawUnsafe(
        'SELECT 1 FROM "' +
          table +
          '" t LEFT JOIN "Announcement" a ON a.id=t."announcementId" WHERE a.id IS NULL',
      ),
    ).toEqual([]);
  }
  if (pair === 'publish delete' || pair === 'delete publish') {
    expect([
      [200, 409],
      [404, 200],
    ]).toContainEqual(
      pair === 'publish delete' ? [left, right] : [right, left],
    );
    if (!row) {
      expect(pair === 'publish delete' ? right : left).toBe(200);
      return;
    }
    expect(pair === 'publish delete' ? left : right).toBe(200);
  }
  if (pair === 'update delete') {
    expect([200, 404]).toContain(left);
    expect(right).toBe(200);
    expect(rows).toEqual([]);
    return;
  }
  if (
    pair === 'publish publish' ||
    pair === 'withdraw withdraw' ||
    pair === 'replace replace'
  )
    expect([left, right].sort()).toEqual([200, 409]);
  if (pair === 'update update') {
    expect([left, right]).toEqual([200, 200]);
    expect([a.id, b.id]).toContain(row?.title);
    expect(row?.status).toBe('DRAFT');
  }
  if (pair === 'publish update' || pair === 'withdraw replace') {
    expect(left).toBe(200);
    expect([200, 409]).toContain(right);
  }
  if (pair.includes('publish'))
    expect(row).toMatchObject({
      status: 'PUBLISHED',
      publishedAt: expect.any(Date),
      publishedByAccountId: x === 'publish' && left === 200 ? a.id : b.id,
    });
  if (pair.includes('withdraw') || pair.includes('replace')) {
    expect(row).toMatchObject({
      status: 'WITHDRAWN',
      publishedByAccountId: b.id,
      publishedAt: new Date(root.publishedAt!),
      withdrawnAt: expect.any(Date),
      withdrawnByAccountId: left === 200 || x === 'replace' ? a.id : b.id,
    });
    const copies = rows.filter((r) => r.previousAnnouncementId === id);
    expect(copies).toHaveLength(
      pair.includes('replace') && (x === 'replace' || right === 200) ? 1 : 0,
    );
    if (copies.length)
      expect(copies[0]).toMatchObject({
        status: 'DRAFT',
        title: root.title,
        facultyTargets: [{ facultyId: f.faculty.id }],
        majorTargets: [{ majorId: f.major.id }],
        createdByAccountId: x === 'replace' && left === 200 ? a.id : b.id,
      });
  }
  const title =
    pair === 'update update'
      ? row!.title
      : pair === 'publish update' && right === 200
        ? b.id
        : root.title;
  expect(row).toMatchObject({
    title,
    content: root.content,
    facultyTargets: title !== b.id ? [{ facultyId: f.faculty.id }] : [],
    majorTargets: title !== a.id ? [{ majorId: f.major.id }] : [],
  });
});
it('K history during replacement creation', async () => {
  const f = setup(),
    { id } = await f.publish();
  await f.service.withdraw(f.dean.id, id);
  expect(
    await barrier(
      hold(id),
      [() => f.service.createRepublication(f.dean.id, id)],
      async () => {
        expect(
          (await f.service.getManagement(f.b.id, id)).nextAnnouncement,
        ).toBeNull();
      },
    ),
  ).toEqual([200]);
  const copy = await f.db.announcement.findFirstOrThrow({
    where: { previousAnnouncementId: id },
  });
  expect(
    (await f.service.getManagement(f.b.id, id)).nextAnnouncement,
  ).toMatchObject({ id: copy.id });
});
it.each([401, 403])(
  'K account change commits first, publication rejected with %i',
  async (status) => {
    const f = setup(),
      actor = await f.staff('DEANSHIP'),
      d = await f.create(),
      before = await f.snapshot();
    expect(
      await barrier(
        (tx) =>
          tx.account.update({
            where: { id: actor.id },
            data:
              status === 401 ? { status: 'DISABLED' } : { role: 'SUPERVISOR' },
          }),
        [() => f.service.publish(actor.id, d.id)],
      ),
    ).toEqual([status]);
    expect(await f.snapshot()).toEqual(before);
  },
);
it('K publication holds account until commit before disable', async () => {
  const f = setup(),
    actor = await f.staff('DEANSHIP'),
    d = await f.create();
  let disable!: Promise<unknown>;
  expect(
    await barrier(
      hold(d.id),
      [() => f.service.publish(actor.id, d.id)],
      async (tx) => {
        disable = Promise.resolve(
          f.db.account.update({
            where: { id: actor.id },
            data: { status: 'DISABLED' },
          }),
        );
        await waitForQueue(tx, 2);
      },
    ),
  ).toEqual([200]);
  await expect(disable).resolves.toMatchObject({ status: 'DISABLED' });
  expect(await f.snapshot()).toMatchObject([
    { status: 'PUBLISHED', publishedByAccountId: actor.id },
  ]);
});
it('K real foreign key failure rolls back scalar and target changes', async () => {
  const f = setup(),
    d = await f.create({ targetAll: false, facultyIds: [f.faculty.id] }),
    before = await f.snapshot();
  const hook = f.service as unknown as {
    replaceAudience: (
      tx: Tx,
      id: string,
      audience: AnnouncementAudience,
    ) => Promise<void>;
  };
  const original = hook.replaceAudience.bind(hook);
  jest
    .spyOn(hook, 'replaceAudience')
    .mockImplementationOnce((tx, id, audience) =>
      original(tx, id, { ...audience, majorIds: [randomUUID()] }),
    );
  await expect(
    f.service.updateDraft(f.dean.id, d.id, {
      title: 'changed',
      majorIds: [f.major.id],
      facultyIds: [],
    }),
  ).rejects.toMatchObject({ code: 'P2003' });
  expect(await f.snapshot()).toEqual(before);
});
it('K management detail cannot return a draft revision created after demotion', async () => {
  const f = setup(),
    actor = await f.staff('DEANSHIP'),
    d = await f.create();
  const hook = f.service as unknown as {
    assertDeanship: (db: Tx, id: string) => Promise<void>;
  };
  const check = hook.assertDeanship.bind(hook);
  jest.spyOn(hook, 'assertDeanship').mockImplementationOnce(async (db, id) => {
    await check(db, id);
    await f.db.account.update({ where: { id }, data: { role: 'SUPERVISOR' } });
    await f.service.updateDraft(f.b.id, d.id, { title: 'After demotion' });
  });
  const result = await f.service.getManagement(actor.id, d.id).then(
    (r) => r.title,
    (e) => e.status,
  );
  expect([d.title, 403]).toContain(result);
});
it('K ANN-02 viewer affiliation, rows and totals share a snapshot across a move and publication', async () => {
  const f = setup();
  const actor = f.other;
  const profile = await f.db.universityStudent.findUniqueOrThrow({
    where: { id: actor.universityStudentId },
  });
  const old = { targetAll: false, majorIds: [profile.majorId] };
  const first = await f.publish(old);
  const current = await f.publish({
    targetAll: false,
    facultyIds: [f.faculty.id],
  });
  const resolve = f.audience.resolveViewer.bind(f.audience);
  jest
    .spyOn(f.audience, 'resolveViewer')
    .mockImplementationOnce(async (id, db) => {
      const viewer = await resolve(id, db);
      await f.db.universityStudent.update({
        where: { id: profile.id },
        data: { majorId: f.major.id },
      });
      await f.publish(old);
      return viewer;
    });
  const page = await f.service.listPublic(actor.id, { page: 1, limit: 1 });
  expect(page).toMatchObject({
    total: 1,
    hasMore: false,
    items: [{ id: first.id }],
  });
  expect(await f.service.listPublic(actor.id, {})).toMatchObject({
    total: 1,
    items: [{ id: current.id }],
  });
});
