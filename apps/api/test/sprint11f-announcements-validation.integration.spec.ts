import { randomUUID } from 'node:crypto';
import { announcementSuite, draft, manage } from './helpers/announcements';
const setup = announcementSuite();
const invalid: Record<string, unknown[]> = {
  title: [null, '', '   ', 1, 'x'.repeat(201), 'a\0b'],
  content: [null, '', ' \n', false, 'x'.repeat(10001), 'a\0b'],
  category: ['INVALID', 'general', 2, null],
  priority: ['invalid', 'normal', 1, null],
  targetAll: [null, 'true', 'false', 1, 0, [], {}],

  facultyIds: [
    null,
    'bad',
    ['bad'],
    [randomUUID()],
    Array.from({ length: 501 }, () => randomUUID()),
  ],
  majorIds: [
    null,
    {},
    ['bad'],
    [randomUUID()],
    Array.from({ length: 501 }, () => randomUUID()),
  ],
};
it.each(Object.keys(invalid))(
  'C create and PATCH reject invalid %s atomically',
  async (field) => {
    const f = setup(),
      a = await f.create();
    for (const value of invalid[field]) {
      const data = {
        ...(['facultyIds', 'majorIds'].includes(field)
          ? { targetAll: false }
          : {}),
        [field]: value,
      };
      await f.reject('post', manage, { ...draft, ...data });
      await f.reject('patch', manage + '/' + a.id, data);
    }
  },
);
it('C creation requires title, content, category and explicit targetAll', async () => {
  const f = setup();
  for (const key of Object.keys(draft))
    await f.reject('post', manage, { ...draft, [key]: undefined });
});
it('C rejects empty audience, conflicting targets, repeated and case-equivalent IDs', async () => {
  const f = setup();
  for (const data of [
    { targetAll: false },
    { targetAll: false, facultyIds: [], majorIds: [] },
    { facultyIds: [f.faculty.id] },
    { majorIds: [f.major.id] },
  ])
    await f.reject('post', manage, { ...draft, ...data });
  for (const [key, id] of [
    ['majorIds', f.major.id],
    ['facultyIds', f.faculty.id],
  ])
    for (const other of [id, id.toUpperCase()])
      await f.reject('post', manage, {
        ...draft,
        targetAll: false,
        [key]: [id, other],
      });
});
it('C every category, Unicode boundaries, trimming and default priority', async () => {
  const f = setup();
  for (const category of [
    'ACADEMIC_CALENDAR',
    'POLICY',
    'REGISTRATION',
    'OPPORTUNITIES',
    'OPERATIONS',
    'STAFF_INSTRUCTIONS',
    'GENERAL',
  ]) {
    const r = await f
      .http('post', manage, {
        ...draft,
        title: ' أ ',
        content: '  中文\nمرحبا 🙂  ',
        category,
        facultyIds: [],
        majorIds: [],
      })
      .expect(201);
    expect(r.body).toMatchObject({
      title: 'أ',
      content: '中文\nمرحبا 🙂',
      category,
      priority: 'NORMAL',
    });
    const data = {
      title: '😀'.repeat(200),
      content: '文'.repeat(10000),
      priority: 'IMPORTANT',
    };
    expect(
      (await f.http('patch', manage + '/' + r.body.id, data).expect(200)).body,
    ).toMatchObject(data);
  }
});
it.each([
  'id',
  'status',
  'effectiveStatus',
  'createdByAccountId',
  'publishedByAccountId',
  'withdrawnByAccountId',
  'publishedAt',
  'withdrawnAt',
  'previousAnnouncementId',
  'nextAnnouncement',
  'createdAt',
  'updatedAt',
  'accountIds',
  'surprise',
])('C server-controlled or unknown %s cannot be assigned', async (field) => {
  const f = setup(),
    a = await f.create(),
    extra = { [field]: randomUUID() };
  await f.reject('post', manage, { ...draft, ...extra });
  await f.reject('patch', manage + '/' + a.id, extra);
});
it.each([
  'https://example.org',
  'http://example.org/path?q=a&x=2#frag',
  'https://例子.测试/路径',
  ' https://EXAMPLE.org/%20 ',
])('D stores canonical safe link %s and clears it', async (linkUrl) => {
  const f = setup(),
    r = await f.http('post', manage, { ...draft, linkUrl }).expect(201);
  const url = new URL(linkUrl.trim()).href;
  expect(r.body.linkUrl).toBe(url);
  expect((await f.snapshot())[0].linkUrl).toBe(url);
  await f
    .http('patch', manage + '/' + r.body.id, { linkUrl: null })
    .expect(200);
  expect((await f.snapshot())[0].linkUrl).toBeNull();
});
it('D explicit null and omitted links persist as null', async () => {
  const f = setup();
  for (const linkUrl of [null, undefined])
    expect(
      (await f.http('post', manage, { ...draft, linkUrl }).expect(201)).body
        .linkUrl,
    ).toBeNull();
});
it.each([
  'javascript:alert(1)',
  'data:text/plain,foo',
  'file:///tmp/foo',
  'ftp://example.org',
  '/relative',
  '//example.org',
  'https://',
  'https://user@example.org',
  'https://:pass@example.org',
  'https://user:pass@example.org',
  'https://example.org/a\nb',
  'https://example.org/a\tb',
  'https://example.org/a\u0001b',
  'https://example.org/a\0b',
  'https://example.org/' + 'x'.repeat(2049),
])('D unsafe link case %# rejected by HTTP', async (linkUrl) => {
  const f = setup(),
    a = await f.create();
  await f.reject('post', manage, { ...draft, linkUrl });
  await f.reject('patch', manage + '/' + a.id, { linkUrl });
});
it('D direct service rejects credentials, protocols, malformed and oversized normalized links', async () => {
  const f = setup();
  for (const linkUrl of [
    'javascript:foo',
    'ftp://example.org',
    'https://a:b@example.org',
    '/invalid',
    'https://example.org/' + '文'.repeat(300),
  ]) {
    await expect(f.create({ linkUrl })).rejects.toMatchObject({ status: 400 });
    expect(await f.snapshot()).toEqual([]);
  }
});
it.each(['\u0001', '\0'])(
  'D unsafe control PATCH case %# rejected by HTTP',
  async (control) => {
    const f = setup(),
      a = await f.create();
    await f.reject('patch', manage + '/' + a.id, {
      linkUrl: 'https://example.org/a' + control + 'b',
    });
  },
);
it('D direct service rejects embedded controls before URL normalization', async () => {
  const f = setup();
  await expect(
    f.create({ linkUrl: 'https://example.org/a\nb' }),
  ).rejects.toMatchObject({ status: 400 });
});

it('C rejects retired roles even with otherwise valid create and PATCH bodies', async () => {
  const f = setup(),
    d = await f.create();
  for (const roles of [[], ['STUDENT'], ['CLUB'], null, 'DEANSHIP']) {
    await f.reject('post', manage, { ...draft, roles });
    await f.reject('patch', manage + '/' + d.id, { title: 'forged', roles });
  }
});
it('C 500 valid targets per dimension, partial changes and explicit clearing', async () => {
  const f = setup();
  const make = () =>
    Array.from({ length: 500 }, () => ({
      id: randomUUID(),
      name: randomUUID(),
    }));
  const faculties = make(),
    majors = make().map((m, i) => ({ ...m, facultyId: faculties[i].id }));
  await f.db.faculty.createMany({ data: faculties });
  await f.db.major.createMany({ data: majors });
  const facultyIds = faculties.map((x) => x.id).sort(),
    majorIds = majors.map((x) => x.id).sort();
  const created = (
    await f
      .http('post', manage, {
        ...draft,
        targetAll: false,
        facultyIds,
        majorIds,
      })
      .expect(201)
  ).body;
  const check = (r: typeof created, fac: string[], maj: string[]) => {
    expect(r.faculties.map((x: { id: string }) => x.id).sort()).toEqual(fac);
    expect(r.majors.map((x: { id: string }) => x.id).sort()).toEqual(maj);
    expect(r).not.toHaveProperty('roles');
  };
  check(created, facultyIds, majorIds);
  const patch = async (input: object) =>
    (await f.http('patch', manage + '/' + created.id, input).expect(200)).body;
  check(await patch({ title: 'new' }), facultyIds, majorIds);
  check(await patch({ facultyIds: [] }), [], majorIds);
  check(await patch({ majorIds: [], facultyIds }), facultyIds, []);
  check(await patch({ targetAll: true, facultyIds: [] }), [], []);
});
