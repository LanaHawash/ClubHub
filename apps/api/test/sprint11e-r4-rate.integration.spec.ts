import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { messagingSuite, student, message } from './helpers/messaging';
import { createClub } from './helpers/notification-fixtures';

const root = '/messages/conversations';
describe('account allowances', () => {
  const setup = messagingSuite();
  it('shares quota across tokens, conversations and sides, isolates creation and resets after 60 seconds', async () => {
    const f = await setup();
    await f.assign(f.owner);
    const second = await createClub(f.db, randomUUID());
    const a = await f.create(),
      b = await f.create(f.other.id);
    await f.service.sendMessage(f.other.id, b.id, message());
    const api = request(f.app.getHttpServer());
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
    const token = (secret: string) =>
      new JwtService().sign(
        {
          sub: f.owner.id,
          role: 'STUDENT',
          purpose: 'access',
          jti: randomUUID(),
        },
        { secret, expiresIn: '10m' },
      );
    const tokens = [
      f.sign(f.owner.id),
      token(f.app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET')),
    ];
    expect(tokens[0]).not.toBe(tokens[1]);
    const create = (jwt: string, clubId: string) =>
      api
        .post(root)
        .set('Authorization', 'Bearer ' + jwt)
        .send({ clubId });
    const send = (i: number) =>
      api
        .post(root + '/' + (i % 2 ? b : a).id + '/messages')
        .set('Authorization', 'Bearer ' + tokens[Math.floor(i / 2) % 2])
        .send({ ...message(), ...(i % 2 ? f.scope : student) });
    await create(token(randomUUID()), second.id)
      .set('X-Account-Id', f.owner.id)
      .expect(401);
    for (let i = 0; i < 20; i++)
      await create(tokens[i % 2], f.club.id)
        .expect(201)
        .expect('X-RateLimit-Remaining', String(19 - i));
    await create(tokens[0], second.id).expect(429).expect('Retry-After', '60');
    expect(
      await f.db.clubConversation.count({ where: { clubId: second.id } }),
    ).toBe(0);
    for (let i = 0; i < 30; i++)
      await send(i)
        .expect(201)
        .expect('X-RateLimit-Limit', '30')
        .expect('X-RateLimit-Remaining', String(29 - i))
        .expect('X-RateLimit-Reset', '60');
    const snapshot = () =>
      f.db.clubConversation.findMany({
        where: { clubId: f.club.id },
        orderBy: { id: 'asc' },
        include: { messages: { orderBy: { sequence: 'asc' } } },
      });
    const before = await snapshot();
    for (const i of [0, 3])
      await send(i).expect(429).expect('Retry-After', '60');
    clock.mockReturnValue(start + 59000);
    await send(1).expect(429).expect('Retry-After', '1');
    expect(await snapshot()).toEqual(before);
    clock.mockReturnValue(start + 61000);
    await send(2).expect(201).expect('X-RateLimit-Remaining', '29');
    await create(tokens[1], second.id)
      .expect(201)
      .expect('X-RateLimit-Remaining', '19');
  });
});

describe('IP protection', () => {
  const setup = messagingSuite();
  it('counts anonymous attempts before authentication and keeps unrelated routes independent', async () => {
    const f = await setup();
    await f.app.listen(0, '127.0.0.1');
    const api = request(f.app.getHttpServer());
    jest.spyOn(Date, 'now').mockReturnValue(Date.now());
    for (let i = 0; i < 1000; i++)
      await api
        .post(root)
        .expect(401)
        .expect('X-RateLimit-Remaining', String(999 - i));
    await api
      .post(root)
      .set('Authorization', 'Bearer ' + f.sign(f.owner.id))
      .send({ clubId: f.club.id })
      .expect(429)
      .expect('Retry-After', '60');
    expect(
      await f.db.clubConversation.count({ where: { clubId: f.club.id } }),
    ).toBe(0);
    await api
      .get('/')
      .expect(200)
      .expect('X-RateLimit-Limit', '1000')
      .expect('X-RateLimit-Remaining', '999');
  });
});
