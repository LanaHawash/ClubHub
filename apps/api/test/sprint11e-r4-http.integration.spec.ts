import 'reflect-metadata';
import request from 'supertest';
import { validate } from 'class-validator';
import { SendMessageDto } from '../src/modules/messages/dto/messages.dto';
import { message, messagingSuite, student } from './helpers/messaging';

const setup = messagingSuite();
const root = '/messages/conversations';
async function conversation() {
  const f = await setup();
  const { id } = await f.create();
  const api = request(f.app.getHttpServer());
  const path = root + '/' + id + '/messages';
  const post = (body: string) =>
    api
      .post(path)
      .set('Authorization', 'Bearer ' + f.sign(f.owner.id))
      .send(message(body));
  return { ...f, id, path, api, post };
}

it.each([null, 'ليلى صالح'])(
  'limits profile %p to authorized club views',
  async (name) => {
    const f = await conversation();
    await f.assign();
    const former = await f.assign(f.second, 'SECOND_ADMIN');
    await former.revoke();
    await f.send(f.id);
    await f.reply(f.id);
    if (name === null)
      await f.db.account.update({
        where: { id: f.owner.id },
        data: { universityStudentId: null },
      });
    else
      await f.db.universityStudent.update({
        where: { id: f.owner.universityStudentId },
        data: { fullName: name },
      });
    for (const path of [root, f.path]) {
      const read = (account: string, scope: object) =>
        f.api
          .get(path)
          .set('Authorization', 'Bearer ' + f.sign(account))
          .query(scope);
      const denied = await read(f.second.id, f.scope).expect(403);
      expect(denied.text).not.toContain(f.owner.id);
      if (name) expect(denied.text).not.toContain(name);
      for (const admin of [true, false]) {
        const response = await read(
          admin ? f.admin.id : f.owner.id,
          admin ? f.scope : student,
        ).expect(200);
        const data = path === root ? response.body.items[0] : response.body;
        expect(response.text).not.toMatch(
          /"(email|passwordHash|universityStudentId|universityStudent|studentNumber|phone|student|account|role|fullName)":/i,
        );
        if (admin)
          expect(data).toMatchObject({
            studentAccountId: f.owner.id,
            studentDisplayName: name,
          });
        else {
          expect(response.text).not.toMatch(
            /"(studentDisplayName|studentAccountId|senderAccountId)":/,
          );
          expect(response.text).not.toContain(f.admin.id);
          if (name) expect(response.text).not.toContain(name);
        }
      }
    }
  },
);

it('rejects embedded NUL without advancing the sequence or storing a prefix', async () => {
  const f = await conversation();
  const response = await f.post('left\u0000right');
  const row = await f.db.clubConversation.findUniqueOrThrow({
    where: { id: f.id },
    include: { messages: true },
  });
  expect({
    status: response.status,
    sequence: row.lastSequence,
    bodies: row.messages.map((m) => m.body),
  }).toEqual({ status: 400, sequence: 0n, bodies: [] });
});
it('round trips multilingual multiline text and literal HTML through HTTP', async () => {
  const f = await conversation();
  const body = 'مرحبا 🌍\nこんにちは\n<b>hello & welcome</b>';
  expect((await f.post(body).expect(201)).body.body).toBe(body);
  const history = await f.api
    .get(f.path)
    .set('Authorization', 'Bearer ' + f.sign(f.owner.id))
    .query(student)
    .expect(200);
  expect(history.body.items[0].body).toBe(body);
});
it('accepts the same 4000 Unicode characters as the DTO', async () => {
  const f = await conversation();
  const body = '🙂'.repeat(4000);
  expect(
    await validate(Object.assign(new SendMessageDto(), message(body))),
  ).toEqual([]);
  await f.post(body).expect(201);
});
it('preserves bigint precision and exclusive history boundaries above MAX_SAFE_INTEGER', async () => {
  const f = await conversation();
  const base = 9007199254740992n;
  await f.db.clubConversation.update({
    where: { id: f.id },
    data: { lastSequence: base },
  });
  for (const offset of [1n, 2n])
    expect((await f.send(f.id)).sequence).toBe(String(base + offset));
  const page = (beforeSequence: string) =>
    f.service.listMessages(f.owner.id, f.id, {
      ...student,
      limit: 100,
      beforeSequence,
    });
  expect((await page(String(base + 2n))).items.map((m) => m.sequence)).toEqual([
    String(base + 1n),
  ]);
  expect(await page('1')).toMatchObject({
    items: [],
    hasMore: false,
    nextBeforeSequence: null,
  });
});
it('handles exhausted bigint sequences without a server error or partial write', async () => {
  const f = await conversation();
  const max = 9223372036854775807n;
  await f.db.clubConversation.update({
    where: { id: f.id },
    data: { lastSequence: max },
  });
  const response = await f.post('overflow');
  const row = await f.db.clubConversation.findUniqueOrThrow({
    where: { id: f.id },
    include: { messages: true },
  });
  expect(row.messages).toHaveLength(0);
  expect(row.lastSequence).toBe(max);
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(response.status).toBeLessThan(500);
});
