import { announcementSuite, manage, pub, draft } from './helpers/announcements';
const setup = announcementSuite();
const future = '2099-03-01T10:00:00.000Z';
it('E draft metadata, visibility, partial edits, replacement of all target types and cascade deletion', async () => {
  const f = setup(),
    id = (await f.http('post', manage, draft).expect(201)).body.id,
    url = manage + '/' + id;
  let expected: Record<string, unknown> = {
    ...draft,
    id,
    createdByAccountId: f.dean.id,
    priority: 'NORMAL',
    status: 'DRAFT',
    publishedByAccountId: null,
    withdrawnByAccountId: null,
    publishedAt: null,
    withdrawnAt: null,
    previousAnnouncementId: null,
    nextAnnouncement: null,
    linkUrl: null,
    displayUntil: null,
    roles: [],
    faculties: [],
    majors: [],
  };
  expect((await f.http('get', url).expect(200)).body).toMatchObject(expected);
  for (const token of [
    null,
    f.A,
    f.auth(f.owner.id),
    f.auth(f.clubUser.id),
    f.auth(f.supervisor.id),
  ])
    expect(
      (await f.http('get', pub, undefined, token).expect(200)).body.items,
    ).toEqual([]);
  for (const patch of [
    {},
    { title: 'Changed' },
    { content: 'Body' },
    { category: 'POLICY' },
    { priority: 'IMPORTANT' },
    { linkUrl: 'https://example.org/a' },
    { linkUrl: 'http://example.org/b' },
    { linkUrl: null },
    { displayUntil: future },
    { displayUntil: '2099-04-01T00:00:00.000Z' },
    { displayUntil: null },
  ]) {
    expected = { ...expected, ...patch };
    expect(
      (await f.http('patch', url, patch, f.B).expect(200)).body,
    ).toMatchObject(expected);
  }
  const audience = {
    targetAll: false,
    roles: ['STUDENT'],
    facultyIds: [f.faculty.id],
    majorIds: [f.major.id],
  };
  await f.reject('patch', url, { targetAll: false });
  await f.reject('patch', url, { roles: ['CLUB'] });
  const specific = (await f.http('patch', url, audience).expect(200)).body;
  expect(specific).toMatchObject({
    roles: ['STUDENT'],
    faculties: [{ id: f.faculty.id }],
    majors: [{ id: f.major.id }],
  });
  await f.reject('patch', url, { title: 'bad', targetAll: true });
  await f.reject('patch', url, { roles: [], facultyIds: [], majorIds: [] });
  expect(
    (
      await f
        .http('patch', url, {
          targetAll: true,
          roles: [],
          facultyIds: [],
          majorIds: [],
        })
        .expect(200)
    ).body,
  ).toMatchObject(expected);
  await f.http('patch', url, audience).expect(200);
  await f.http('delete', url).expect(204);
  expect(
    (await f.db.announcementRoleTarget.count()) +
      (await f.db.announcementFacultyTarget.count()) +
      (await f.db.announcementMajorTarget.count()),
  ).toBe(0);
  await f.reject('get', url, undefined, 404);
  await f.reject('post', url + '/publish', {}, 404);
});
it('F second dean publishes without changing authorship or audience; published fields are immutable', async () => {
  const f = setup(),
    a = await f.create({
      targetAll: false,
      roles: ['STUDENT'],
      majorIds: [f.major.id],
    }),
    url = manage + '/' + a.id;
  const original = (await f.snapshot())[0],
    start = Date.now();
  const result = (await f.http('post', url + '/publish', {}, f.B).expect(200))
    .body;
  expect(result).toMatchObject({
    createdByAccountId: f.dean.id,
    publishedByAccountId: f.b.id,
    status: 'PUBLISHED',
    effectiveStatus: 'PUBLISHED',
  });
  expect(Date.parse(result.publishedAt)).toBeGreaterThanOrEqual(start);
  expect(Date.parse(result.publishedAt)).toBeLessThanOrEqual(Date.now());
  expect((await f.snapshot())[0]).toMatchObject({
    roleTargets: original.roleTargets,
    majorTargets: original.majorTargets,
  });
  for (const token of [null, f.auth(f.owner.id)])
    expect(
      (await f.http('get', pub, undefined, token)).body.items,
    ).toMatchObject([{ id: a.id }]);
  for (const data of [
    { title: 'new' },
    { content: 'new' },
    { category: 'POLICY' },
    { priority: 'IMPORTANT' },
    { linkUrl: 'https://example.org' },
    { roles: ['CLUB'] },
    { displayUntil: future },
  ])
    await f.reject('patch', url, data, 409);
  await f.reject('delete', url, undefined, 409);
  await f.reject('post', url + '/publish', {}, 409);
  await f.reject('post', url + '/republication', {}, 409);
});
it('I withdrawal preserves publication and replacement chains, including abandoned correction drafts', async () => {
  const f = setup(),
    d = await f.create({
      category: 'POLICY',
      priority: 'IMPORTANT',
      linkUrl: 'https://example.org',
      displayUntil: future,
      targetAll: false,
      roles: ['CLUB'],
      majorIds: [f.major.id],
      facultyIds: [f.faculty.id],
    }),
    url = manage + '/' + d.id;
  for (const action of ['withdraw', 'republication'])
    await f.reject('post', url + '/' + action, {}, 409);
  const p = await f.service.publish(f.b.id, d.id);
  const w = await f.service.withdraw(f.dean.id, d.id);
  expect(w).toMatchObject({
    ...p,
    status: 'WITHDRAWN',
    effectiveStatus: 'WITHDRAWN',
    updatedAt: expect.any(Date),
    withdrawnAt: expect.any(Date),
    withdrawnByAccountId: f.dean.id,
  });
  expect((await f.service.listPublic(undefined, {})).items).toEqual([]);
  for (const action of ['publish', 'withdraw'])
    await f.reject('post', url + '/' + action, {}, 409);
  await f.reject('patch', url, { content: 'illegal' }, 409);
  await f.reject('delete', url, undefined, 409);
  const abandoned = await f.service.createRepublication(f.b.id, d.id);
  await f.reject('post', url + '/republication', {}, 409);
  await f.service.deleteDraft(f.dean.id, abandoned.id);
  const copy = await f.service.createRepublication(f.b.id, d.id);
  expect(copy.id).not.toBe(d.id);
  expect(copy).toMatchObject({
    title: d.title,
    content: d.content,
    category: d.category,
    priority: d.priority,
    linkUrl: d.linkUrl,
    targetAll: false,
    roles: d.roles,
    faculties: d.faculties,
    majors: d.majors,
    status: 'DRAFT',
    displayUntil: null,
    createdByAccountId: f.b.id,
    publishedAt: null,
    publishedByAccountId: null,
    withdrawnAt: null,
    withdrawnByAccountId: null,
    previousAnnouncementId: d.id,
  });
  expect(await f.service.getManagement(f.dean.id, d.id)).toEqual({
    ...w,
    nextAnnouncement: { id: copy.id, status: 'DRAFT' },
  });
  expect((await f.service.listPublic(undefined, {})).items).toEqual([]);
  await f.service.updateDraft(f.b.id, copy.id, { title: 'Correction' });
  await f.service.publish(f.dean.id, copy.id);
  expect((await f.service.listPublic(undefined, {})).items).toMatchObject([
    { id: copy.id, title: 'Correction' },
  ]);
  await f.service.withdraw(f.b.id, copy.id);
  const third = await f.service.createRepublication(f.dean.id, copy.id);
  expect(await f.service.getManagement(f.b.id, copy.id)).toMatchObject({
    previousAnnouncementId: d.id,
    nextAnnouncement: { id: third.id, status: 'DRAFT' },
  });
  await expect(
    f.db.announcement.delete({ where: { id: d.id } }),
  ).rejects.toMatchObject({ code: 'P2003' });
});
it('H exact boundary is exclusive, derived without writes, and expired publications can be withdrawn', async () => {
  const f = setup(),
    until = Date.parse(future);
  const a = await f.publish({ displayUntil: future }),
    permanent = await f.publish(),
    pending = await f.create({ displayUntil: future }),
    before = await f.snapshot();
  jest.useFakeTimers({
    now: until - 1,
    doNotFake: [
      'nextTick',
      'setImmediate',
      'setTimeout',
      'setInterval',
      'queueMicrotask',
      'performance',
      'hrtime',
    ],
  });
  try {
    const visible = async () =>
      (await f.service.listPublic(undefined, {})).items.map((x) => x.id).sort();
    expect(await visible()).toEqual([a.id, permanent.id].sort());
    for (const instant of [until, until + 1]) {
      jest.setSystemTime(instant);
      expect(await visible()).toEqual([permanent.id]);
      expect(await f.service.getManagement(f.dean.id, a.id)).toMatchObject({
        status: 'PUBLISHED',
        effectiveStatus: 'EXPIRED',
      });
      for (const [status, ids] of [
        ['EXPIRED', [a.id]],
        ['PUBLISHED', [permanent.id]],
        ['ALL', [a.id, permanent.id, pending.id]],
      ] as const) {
        const r = await f.service.listManagement(f.dean.id, {
          status:
            status as import('../src/modules/announcements/dto/announcements.dto').AnnouncementManagementFilter,
        });
        expect(r.items.map((x) => x.id).sort()).toEqual([...ids].sort());
      }
      await expect(
        f.service.publish(f.dean.id, pending.id),
      ).rejects.toMatchObject({ status: 400 });
      expect(await f.snapshot()).toEqual(before);
    }
    expect((await f.service.withdraw(f.dean.id, a.id)).effectiveStatus).toBe(
      'WITHDRAWN',
    );
    await f.service.updateDraft(f.b.id, pending.id, { displayUntil: null });
    await f.service.publish(f.dean.id, pending.id);
    expect(await visible()).toEqual([permanent.id, pending.id].sort());
  } finally {
    jest.useRealTimers();
  }
});
it('H timezone normalization and rejection of ambiguous or invalid instants on create and update', async () => {
  const f = setup(),
    d = await f.create(),
    url = manage + '/' + d.id;
  const r = await f
    .http('patch', url, { displayUntil: '2099-03-01T12:00:00+02:00' })
    .expect(200);
  expect(r.body.displayUntil).toBe(future);
  for (const displayUntil of [
    '2001-01-01T00:00:00Z',
    '2099-02-30T10:00:00Z',
    '2099-01-01',
    '2099-01-01T00:00:00',
    'not-a-date',
    123,
  ]) {
    await f.reject('post', manage, { ...draft, displayUntil });
    await f.reject('patch', url, { displayUntil });
  }
});
