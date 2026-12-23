import { randomUUID } from 'node:crypto';
import { announcementSuite, manage, pub, draft } from './helpers/announcements';
import { createStudents } from './helpers/notification-fixtures';
import { TEST_APPLICATION_TABLES } from './helpers/test-database-isolation';
const setup = announcementSuite();
it('G exact viewer sets across 17 audience combinations and changing academic affiliations', async () => {
  const f = setup(),
    { db } = f;
  const [a, b] = await Promise.all([
    createStudents(db, 2),
    createStudents(db, 2),
  ]);
  async function pair(group: typeof a) {
    const first = await db.major.findFirstOrThrow({
      where: { facultyId: group.faculty.id },
    });
    const second = await db.major.create({
      data: { facultyId: group.faculty.id, name: randomUUID() },
    });
    await db.universityStudent.update({
      where: { id: group.accounts[1].universityStudentId },
      data: { majorId: second.id },
    });
    return [first.id, second.id];
  }
  const [a1, a2] = await pair(a),
    [b1, b2] = await pair(b);
  const A = a.faculty.id,
    B = b.faculty.id;
  const viewers = [
    ...a.accounts,
    ...b.accounts,
    f.clubUser,
    f.supervisor,
    f.dean,
    f.b,
  ];
  // Explicit viewer indexes: A1 A2 B1 B2 club supervisor deanA deanB.
  const cases: [object, string][] = [
    [{ targetAll: true }, '01234567'],
    [{ roles: ['STUDENT'] }, '0123'],
    [{ roles: ['CLUB'] }, '4'],
    [{ roles: ['SUPERVISOR'] }, '5'],
    [{ roles: ['DEANSHIP'] }, '67'],
    [{ facultyIds: [A] }, '01'],
    [{ facultyIds: [B] }, '23'],
    [{ majorIds: [a1] }, '0'],
    [{ majorIds: [a2] }, '1'],
    [{ majorIds: [b1] }, '2'],
    [{ facultyIds: [A, B] }, '0123'],
    [{ majorIds: [a1, b2] }, '03'],
    [{ roles: ['CLUB', 'SUPERVISOR'] }, '45'],
    [{ roles: ['CLUB'], facultyIds: [A] }, '014'],
    [{ roles: ['DEANSHIP'], majorIds: [b1] }, '267'],
    [{ facultyIds: [B], majorIds: [a1] }, '023'],
    [{ roles: ['SUPERVISOR'], facultyIds: [A], majorIds: [a1, b1] }, '0125'],
  ];
  const ids: string[] = [];
  for (const [scope] of cases)
    ids.push((await f.publish({ targetAll: false, ...scope })).id);
  const read = async (token: string | null, index: number) => {
    const r = await f.http('get', pub, undefined, token).expect(200);
    const expected = ids.filter(
      (_, i) => index < 0 || cases[i][1].includes(String(index)),
    );
    expect(r.body.items.map((x: { id: string }) => x.id).sort()).toEqual(
      [...expected].sort(),
    );
    expect(r.body.total).toBe(expected.length);
  };
  await read(null, -1);
  for (const [i, v] of viewers.entries()) await read(f.auth(v.id, v.role), i);
  await db.universityStudent.update({
    where: { id: a.accounts[0].universityStudentId },
    data: { majorId: b2 },
  });
  await read(f.auth(a.accounts[0].id, 'STUDENT'), 3);
  const old = f.auth(f.clubUser.id, 'CLUB');
  await db.account.update({
    where: { id: f.clubUser.id },
    data: { role: 'SUPERVISOR' },
  });
  await read(old, 5);
  await db.account.update({
    where: { id: f.clubUser.id },
    data: { status: 'DISABLED' },
  });
  await f.reject('get', pub, undefined, 401, old);
});
it('J stable pages use priority then publication instant then descending ID; management uses creation instant', async () => {
  const f = setup(),
    base = Date.UTC(2022, 0, 1);
  const rows = Array.from({ length: 43 }, (_, i) => ({
    ...draft,
    id: randomUUID(),
    createdByAccountId: f.dean.id,
    publishedByAccountId: f.b.id,
    createdAt: new Date(base + (i % 3) * 1000),
    publishedAt: new Date(base + 10000 + (i % 5) * 1000),
    status: 'PUBLISHED' as const,
    priority: i % 4 === 0 ? ('IMPORTANT' as const) : ('NORMAL' as const),
  }));
  await f.db.announcement.createMany({ data: rows });
  for (const path of [pub, manage]) {
    const expected = [...rows]
      .sort(
        (a, b) =>
          (path === pub
            ? a.priority.localeCompare(b.priority) ||
              +b.publishedAt - +a.publishedAt
            : +b.createdAt - +a.createdAt) || b.id.localeCompare(a.id),
      )
      .map((x) => x.id);
    const seen: string[] = [];
    for (const page of [1, 2, 3, 4]) {
      const r = await f
        .http('get', path + (page === 1 ? '' : '?page=' + page))
        .expect(200);
      expect(r.body).toMatchObject({
        total: 43,
        page,
        limit: 20,
        hasMore: page < 3,
      });
      expect(r.body.items).toHaveLength([20, 20, 3, 0][page - 1]);
      seen.push(...r.body.items.map((x: { id: string }) => x.id));
    }
    expect(seen).toEqual(expected);
    for (const limit of [1, 100]) {
      const r = await f
        .http('get', path + '?page=1&limit=' + limit)
        .expect(200);
      expect(r.body.items.map((x: { id: string }) => x.id)).toEqual(
        expected.slice(0, limit),
      );
    }
  }
});
it('J query boundaries and unknown parameters are rejected by both lists', async () => {
  const f = setup();
  for (const path of [pub, manage])
    for (const query of [
      'page=0',
      'page=-1',
      'page=1.2',
      'page=x',
      'page=1000001',
      'limit=0',
      'limit=-1',
      'limit=2.5',
      'limit=101',
      'limit=x',
      'page=1&page=2',
      'limit=10&limit=20',
      'extra=true',
    ])
      await f.reject('get', path + '?' + query);
  for (const query of [
    'status=published',
    'category=bad',
    'status=PUBLISHED&status=DRAFT',
  ])
    await f.reject('get', manage + '?' + query);
  await f.reject('get', pub + '?status=DRAFT');
});
it('J combined filters, public field allowlist, management audience and history serialization', async () => {
  const f = setup(),
    original = await f.publish({
      targetAll: false,
      category: 'POLICY',
      roles: ['CLUB'],
      majorIds: [f.major.id],
      facultyIds: [f.faculty.id],
    });
  await f.service.withdraw(f.b.id, original.id);
  const copy = await f.service.createRepublication(f.b.id, original.id);
  await f.service.publish(f.dean.id, copy.id);
  const d = await f.create({ category: 'POLICY' });
  await f.create({ title: 'private draft' });
  const result = await f.http('get', pub, undefined, null).expect(200);
  expect(result.body.items).toHaveLength(1);
  expect(result.body.items[0].id).toBe(copy.id);
  expect(Object.keys(result.body.items[0]).sort()).toEqual(
    [
      'id',
      'title',
      'content',
      'category',
      'priority',
      'linkUrl',
      'publishedAt',
      'displayUntil',
    ].sort(),
  );
  for (const [query, ids] of [
    ['category=POLICY', [original.id, d.id, copy.id]],
    ['status=DRAFT&category=POLICY', [d.id]],
    ['status=PUBLISHED', [copy.id]],
    ['status=WITHDRAWN', [original.id]],
  ] as const) {
    const r = await f.http('get', manage + '?' + query).expect(200);
    expect(r.body.items.map((x: { id: string }) => x.id).sort()).toEqual(
      [...ids].sort(),
    );
  }
  expect((await f.http('get', manage + '/' + copy.id)).body).toMatchObject({
    roles: ['CLUB'],
    faculties: [{ id: f.faculty.id }],
    majors: [{ id: f.major.id }],
    previousAnnouncementId: original.id,
    createdByAccountId: f.b.id,
    publishedByAccountId: f.dean.id,
  });
});
it('L lifecycle leaves all unrelated application tables unchanged including seeded messages and notifications', async () => {
  const f = setup();
  await f.assign();
  const chat = await f.createConversationForTest();
  await f.send(chat.id);
  await f.serviceForMessages.markRead(f.admin.id, chat.id, f.scope, '1');
  await f.db.eventNotification.create({
    data: {
      recipientAccountId: f.owner.id,
      kind: 'TEST',
      title: 'notice',
      body: 'body',
      dedupKey: randomUUID(),
    },
  });
  const snapshot = async () => {
    const counts: Record<string, string> = {};
    for (const table of TEST_APPLICATION_TABLES.filter(
      (t) => !t.startsWith('Announcement'),
    )) {
      const [row] = await f.db.$queryRawUnsafe<{ digest: string }[]>(
        'SELECT md5(coalesce(string_agg(to_jsonb(t)::text, chr(10) ORDER BY to_jsonb(t)::text), $$empty$$)) digest FROM "' +
          table +
          '" t',
      );
      counts[table] = row.digest;
    }
    return counts;
  };
  const before = await snapshot();
  const a = await f.create();
  await f.service.updateDraft(f.dean.id, a.id, { title: 'updated' });
  await f.service.publish(f.dean.id, a.id);
  await f.service.listPublic(f.owner.id, {});
  await f.service.withdraw(f.b.id, a.id);
  const b = await f.service.createRepublication(f.b.id, a.id);
  await f.service.deleteDraft(f.dean.id, b.id);
  expect(await snapshot()).toEqual(before);
});
it('L faculty, major, authenticated profile, messaging and notification routes coexist', async () => {
  const f = setup();
  for (const [path, id] of [
    ['faculties', f.faculty.id],
    ['majors', f.major.id],
    ['faculties/' + f.faculty.id + '/majors', f.major.id],
  ]) {
    const r = await f
      .http('get', '/university/' + path, undefined, null)
      .expect(200);
    expect(r.body).toContainEqual(expect.objectContaining({ id }));
  }
  for (const path of [
    '/auth/me',
    '/messages/unread-count?side=STUDENT',
    '/event-notifications/me',
  ])
    await f
      .http('get', path, undefined, f.auth(f.owner.id, 'STUDENT'))
      .expect(200);
});
it('L migrated catalog contains three enums, four primary keys, nine foreign keys and all indexes', async () => {
  const { db } = setup();
  const types = await db.$queryRaw<
    { typname: string }[]
  >`SELECT typname::text FROM pg_type WHERE typtype='e' AND typname LIKE 'Announcement%'`;
  expect(types.map((x) => x.typname).sort()).toEqual([
    'AnnouncementCategory',
    'AnnouncementPriority',
    'AnnouncementStatus',
  ]);
  const keys = await db.$queryRaw<
    { kind: string; rule: string }[]
  >`SELECT contype::text kind, confdeltype::text rule FROM pg_constraint WHERE conname LIKE 'Announcement%'`;
  expect(keys.filter((k) => k.kind === 'p')).toHaveLength(4);
  expect(keys.filter((k) => k.kind === 'f' && k.rule === 'c')).toHaveLength(3);
  expect(keys.filter((k) => k.kind === 'f' && k.rule === 'r')).toHaveLength(6);
  const indexes = await db.$queryRaw<
    { indexname: string; indexdef: string }[]
  >`SELECT indexname::text,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename LIKE 'Announcement%'`;
  expect(indexes).toHaveLength(11);
  expect(
    indexes.find(
      (i) => i.indexname === 'Announcement_previousAnnouncementId_key',
    )?.indexdef,
  ).toContain('UNIQUE');
});
