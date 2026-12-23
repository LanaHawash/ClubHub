import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../src/modules/auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../src/modules/announcements/guards/optional-jwt-auth.guard';
import {
  announcementSuite,
  draft,
  manage,
  origin,
  pub,
  type Method,
} from './helpers/announcements';
const setup = announcementSuite();
const routes = (id: string): [Method, string, object?][] => [
  ['get', manage],
  ['post', manage, draft],
  ['get', manage + '/' + id],
  ['patch', manage + '/' + id, { title: 'spoof' }],
  ['delete', manage + '/' + id],
  ...['publish', 'withdraw', 'republication'].map(
    (action) => ['post', manage + '/' + id + '/' + action] as [Method, string],
  ),
];
it('A resolves real guards, empty resources, CORS and private no-store', async () => {
  const f = setup();
  expect(f.app.get(JwtAuthGuard)).toBeInstanceOf(JwtAuthGuard);
  expect(f.app.get(OptionalJwtAuthGuard)).toBeInstanceOf(OptionalJwtAuthGuard);
  for (const path of [pub, manage]) {
    const r = await f.http('get', path).expect(200);
    expect(r.body).toEqual({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      hasMore: false,
    });
    expect(r.headers['cache-control']).toContain('no-store');
    expect(r.headers['access-control-allow-origin']).toBe(origin);
    expect(r.headers['access-control-allow-credentials']).toBe('true');
  }
});
it('A public Vary preserves Origin and Authorization', async () => {
  const f = setup();
  const variants: string[][] = [];
  for (const token of [null, f.A]) {
    const r = await f.http('get', pub, undefined, token).expect(200);
    variants.push(String(r.headers.vary).toLowerCase().split(/,\s*/));
  }
  const required = expect.arrayContaining(['origin', 'authorization']);
  expect(variants).toEqual([required, required]);
});
it('A invalid and missing IDs are controlled on every parameterized endpoint', async () => {
  const f = setup();
  for (const [id, status] of [
    ['invalid', 400],
    [randomUUID(), 404],
  ] as const)
    for (const [method, path, body] of routes(id).slice(2))
      await f.reject(method, path, body, status);
});
it('A nine HTTP routes and cache contract, action bodies cannot set lifecycle fields', async () => {
  const f = setup();
  const call = async (
    method: Method,
    path: string,
    status: number,
    body?: object,
  ) => {
    const r = await f.http(method, path, body).expect(status);
    expect(r.headers['cache-control']).toContain('no-store');
    if (status !== 204) expect(r.text).not.toMatch(/"(roles|roleTargets)"\s*:/);
    return r;
  };
  const {
      body: { id },
    } = await call('post', manage, 201, draft),
    url = manage + '/' + id;
  await call('patch', url, 200, { title: 'Correct' });
  const forged = {
    title: 'override',
    status: 'DRAFT',
    createdByAccountId: f.b.id,
    publishedByAccountId: f.b.id,
    withdrawnByAccountId: f.b.id,
  };
  const published = await call('post', url + '/publish', 200, forged);
  expect(published.body).toMatchObject({
    title: 'Correct',
    publishedByAccountId: f.dean.id,
    status: 'PUBLISHED',
  });
  await call('get', pub, 200);
  await call('get', manage, 200);
  await call('get', url, 200);
  expect(
    (await call('post', url + '/withdraw', 200, forged)).body
      .withdrawnByAccountId,
  ).toBe(f.dean.id);
  const replacement = await call('post', url + '/republication', 201, forged);
  expect(replacement.body).toMatchObject({
    title: 'Correct',
    createdByAccountId: f.dean.id,
    status: 'DRAFT',
  });
  expect(
    (await call('delete', manage + '/' + replacement.body.id, 204)).text,
  ).toBe('');
});
function credentials() {
  const f = setup(),
    jwt = new JwtService(),
    secret = f.app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET');
  const token = (payload: object = {}, key = secret) =>
    'Bearer ' +
    jwt.sign(
      { sub: f.dean.id, role: 'DEANSHIP', purpose: 'access', ...payload },
      { secret: key },
    );
  return {
    invalid: 'Bearer malformed',
    expired: token({ exp: 1 }),
    refresh: token({ purpose: 'refresh' }),
    signature: token({}, randomUUID()),
    payload: token({ sub: 42 }),
    role: token({ role: 123 }),
    prefix: f.A.slice(7),
    empty: '',
    bearer: 'Bearer ',
    malformed: 'Basic invalid',
  };
}
it('B invalid public credentials never fall back to anonymous access', async () => {
  const f = setup();
  await f.publish();
  for (const value of Object.values(credentials()))
    await f.reject('get', pub, undefined, 401, value);
});
it('B optional guard accepts only a genuinely absent header or an authenticated account', async () => {
  const f = setup(),
    spy = jest.spyOn(JwtAuthGuard.prototype, 'canActivate');
  await f.http('get', pub, undefined, null).expect(200);
  expect(spy).not.toHaveBeenCalled();
  await f.http('get', pub).expect(200);
  expect(spy).toHaveBeenCalled();
});
it('B all eight management routes reject invalid credentials and unauthorized roles without writes', async () => {
  const f = setup(),
    d = await f.create();
  await f.assign();
  await f.assign(f.second, 'SECOND_ADMIN');
  await f.reject('get', pub, undefined, 401, f.auth(f.clubUser.id, 'CLUB'));
  const disabled = await f.staff('DEANSHIP'),
    stale = f.auth(disabled.id);
  await f.db.account.update({
    where: { id: disabled.id },
    data: { status: 'DISABLED' },
  });
  const c = credentials();
  for (const [method, path, body] of routes(d.id)) {
    for (const header of [
      null,
      c.invalid,
      c.expired,
      c.refresh,
      c.signature,
      stale,
    ])
      await f.reject(method, path, body, 401, header);
    for (const account of [
      f.owner,
      f.supervisor,
      f.clubUser,
      f.admin,
      f.second,
    ])
      await f.reject(method, path, body, 403, f.auth(account.id, account.role));
  }
  await f.reject('get', pub, undefined, 401, stale);
  await expect(f.service.createDraft(f.owner.id, draft)).rejects.toMatchObject({
    status: 403,
  });
  await expect(f.service.listManagement(disabled.id, {})).rejects.toMatchObject(
    { status: 401 },
  );
});
it('B database role supersedes old claims and deleting an account invalidates its token', async () => {
  const f = setup(),
    user = await f.staff('DEANSHIP'),
    header = f.auth(user.id);
  await f.http('get', manage, undefined, header).expect(200);
  await f.db.account.update({
    where: { id: user.id },
    data: { role: 'SUPERVISOR' },
  });
  await f.reject('post', manage, draft, 403, header);
  await f
    .http('get', manage, undefined, f.auth(f.dean.id, 'STUDENT'))
    .expect(200);
  await f.db.account.delete({ where: { id: user.id } });
  for (const path of [pub, manage])
    await f.reject('get', path, undefined, 401, header);
});
