import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { messagingSuite, message, student } from './helpers/messaging';
const setup = messagingSuite();
const root = '/messages/conversations',
  count = '/messages/unread-count';
const history = (id: string) => root + '/' + id + '/messages';
const read = (id: string) => root + '/' + id + '/read';
const cache = ['Cache-Control', 'private, no-store'] as const;
const auth = (token: string) => ({ Authorization: 'Bearer ' + token });
it('uses real JWT authentication on every route and rejects disabled and invalid identities', async () => {
  const f = await setup();
  const api = request(f.app.getHttpServer());
  const { id } = await f.create();
  for (const req of [
    () => api.get(root),
    () => api.post(root),
    () => api.get(history(id)),
    () => api.post(history(id)),
    () => api.patch(read(id)),
    () => api.get(count),
  ])
    await req().expect(401);
  await api.get(count).set(auth('invalid')).query(student).expect(401);
  const token = f.sign(f.owner.id);
  await f.db.account.update({
    where: { id: f.owner.id },
    data: { status: 'DISABLED' },
  });
  await api.get(root).set(auth(token)).query(student).expect(401);
});
it('serializes six private endpoints, hides sender identity and preserves sender evidence', async () => {
  const f = await setup();
  await f.assign();
  const api = request(f.app.getHttpServer());
  const owner = auth(f.sign(f.owner.id)),
    admin = auth(f.sign(f.admin.id));
  const {
    body: { id },
  } = await api
    .post(root)
    .set(owner)
    .send({ clubId: f.club.id })
    .expect(201)
    .expect(...cache);
  await api
    .post(history(id))
    .set(admin)
    .send({ ...message(), ...f.scope })
    .expect(403);
  const text = 'العربية\n<b>plain text</b> 👋';
  const dto = message(text);
  const first = await api
    .post(history(id))
    .set(owner)
    .send(dto)
    .expect(201)
    .expect(...cache);
  expect(first.body).toMatchObject({
    sequence: '1',
    side: 'STUDENT',
    body: text,
    createdAt: expect.any(String),
  });
  expect(
    (await api.post(history(id)).set(owner).send(dto).expect(201)).body,
  ).toEqual(first.body);
  await api
    .post(history(id))
    .set(owner)
    .send({ ...dto, body: 'changed' })
    .expect(409);
  const reply = await api
    .post(history(id))
    .set(admin)
    .send({ ...message(), ...f.scope })
    .expect(201);
  expect(reply.body).toMatchObject({
    sequence: '2',
    senderAccountId: f.admin.id,
  });
  const list = await api
    .get(root)
    .set(owner)
    .query({ ...student, page: 1, limit: 10 })
    .expect(200)
    .expect(...cache);
  expect(list.body).toMatchObject({
    items: [
      {
        id,
        lastSequence: '2',
        lastReadSequence: '0',
        club: { name: f.club.name },
        unreadCount: 1,
      },
    ],
    total: 1,
    page: 1,
    limit: 10,
    hasMore: false,
  });
  const inbox = await api.get(root).set(admin).query(f.scope).expect(200);
  expect(inbox.body.items[0].studentAccountId).toBe(f.owner.id);
  const messages = await api
    .get(history(id))
    .set(owner)
    .query({ ...student, limit: 1 })
    .expect(200)
    .expect(...cache);
  expect(messages.body).toMatchObject({
    items: [{ sequence: '2' }],
    nextBeforeSequence: '2',
    hasMore: true,
  });
  expect(list.text + messages.text).not.toContain(f.admin.id);
  await api
    .get(count)
    .set(owner)
    .query(student)
    .expect(200, { unreadCount: 1 })
    .expect(...cache);
  await api
    .patch(read(id))
    .set(owner)
    .send({ ...student, throughSequence: '2' })
    .expect(200, { conversationId: id, lastReadSequence: '2' })
    .expect(...cache);
  await api
    .get(count)
    .set(owner)
    .query(student)
    .expect(200, { unreadCount: 0 });
});
it('rejects forged roles, student ownership, club scope and unsolicited outreach', async () => {
  const f = await setup();
  const assigned = await f.assign();
  const api = request(f.app.getHttpServer());
  const other = auth(f.sign(f.other.id)),
    admin = auth(f.sign(f.admin.id));
  const { id } = await f.create();
  await api
    .post(root)
    .set(auth(f.sign(f.dean.id, 'STUDENT')))
    .send({ clubId: f.club.id })
    .expect(403);
  await api
    .post(root)
    .set(admin)
    .send({ ...f.scope, studentAccountId: f.owner.id })
    .expect(400);
  await api
    .post(history(''))
    .set(admin)
    .send({ ...message(), ...f.scope })
    .expect(404);
  await api.get(history(id)).set(other).query(student).expect(404);
  await api
    .patch(read(id))
    .set(other)
    .send({ ...student, throughSequence: '0' })
    .expect(404);
  await api.post(history(id)).set(other).send(message()).expect(404);
  await api
    .get(count)
    .set(admin)
    .query({ ...f.scope, clubId: randomUUID() })
    .expect(403);
  await f.send(id);
  await assigned.revoke();
  await api.get(root).set(admin).query(f.scope).expect(403);
  await api.get(count).set(admin).query(f.scope).expect(403);
  await api.get(history(id)).set(admin).query(f.scope).expect(403);
  await api
    .post(history(id))
    .set(admin)
    .send({ ...message(), ...f.scope })
    .expect(403);
  await api
    .patch(read(id))
    .set(admin)
    .send({ ...f.scope, throughSequence: '1' })
    .expect(403);
});
it('rejects invalid UUIDs, scopes, unknown fields, invalid cursors and pagination', async () => {
  const f = await setup();
  const api = request(f.app.getHttpServer()),
    owner = auth(f.sign(f.owner.id));
  const { id } = await f.create();
  for (const q of [
    {},
    { side: 'ADMIN' },
    { side: 'CLUB' },
    { ...student, clubId: f.club.id },
    { ...student, page: 0 },
    { ...student, limit: 101 },
    { ...student, page: 1.1 },
    { ...student, accountId: f.other.id },
  ])
    await api.get(root).set(owner).query(q).expect(400);
  for (const throughSequence of [
    '1',
    '-1',
    '1.1',
    '01',
    '9223372036854775808',
    null,
    2,
  ])
    await api
      .patch(read(id))
      .set(owner)
      .send({ ...student, throughSequence })
      .expect(400);
  for (const beforeSequence of ['0', '-1', 'x', '9223372036854775808'])
    await api
      .get(history(id))
      .set(owner)
      .query({ ...student, beforeSequence })
      .expect(400);
  await api.get(history('bad')).set(owner).query(student).expect(400);
  await api
    .patch(read('bad'))
    .set(owner)
    .send({ ...student, throughSequence: '0' })
    .expect(400);
  await api.get(count).set(owner).expect(400);
  await api.post(root).set(owner).send({ clubId: 'bad' }).expect(400);
  await api.post(root).set(owner).send({ clubId: randomUUID() }).expect(404);
  await api.post(history('bad')).set(owner).send(message()).expect(400);
  for (const dto of [
    message(''),
    message(' \n '),
    message('x'.repeat(4001)),
    message('test', 'bad'),
    { ...message(), side: undefined },
    { ...message(), side: 'OTHER' },
    { ...message(), senderAccountId: f.admin.id },
  ])
    await api.post(history(id)).set(owner).send(dto).expect(400);
  await api
    .post(history(id))
    .set(owner)
    .send(message('x'.repeat(4000)))
    .expect(201);
});
