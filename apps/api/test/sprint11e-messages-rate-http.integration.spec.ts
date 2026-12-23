import request from 'supertest';

import {
  messagingSuite,
  message,
} from './helpers/messaging';

const setup = messagingSuite();

it.each([
  ['creation', 20],
  ['send', 30],
] as const)(
  'enforces independent %s limits for accounts sharing one IP',
  async (kind, limit) => {
    const f = await setup();

    const api = request(
      f.app.getHttpServer(),
    );

    const a = await f.create();
    const b = await f.create(f.other.id);

    const post = (other = false) =>
      api
        .post(
          '/messages/conversations' +
            (
              kind === 'send'
                ? '/' +
                  (other ? b.id : a.id) +
                  '/messages'
                : ''
            ),
        )
        .set(
          'Authorization',
          'Bearer ' +
            f.sign(
              other
                ? f.other.id
                : f.owner.id,
            ),
        )
        .send(
          kind === 'send'
            ? message()
            : { clubId: f.club.id },
        );

    // Account A consumes its personal allowance.
    for (let i = 0; i < limit; i++) {
      const response =
        await post().expect(201);

      expect(
        Number(
          response.headers['x-ratelimit-limit'],
        ),
      ).toBe(limit);

      expect(
        Number(
          response.headers['x-ratelimit-remaining'],
        ),
      ).toBe(limit - i - 1);

      if (i === 0) {
        expect(
          Number(
            response.headers['x-ratelimit-reset'],
          ),
        ).toBeGreaterThanOrEqual(59);
      }
    }

    await post().expect(429);

    // Account B uses the same IP but has its
    // own independent allowance.
    const otherResponse =
      await post(true).expect(201);

    expect(
      Number(
        otherResponse.headers['x-ratelimit-limit'],
      ),
    ).toBe(limit);

    expect(
      Number(
        otherResponse.headers['x-ratelimit-remaining'],
      ),
    ).toBe(limit - 1);

    // Account A remains throttled.
    await post().expect(429);

    expect(
      await f.db.clubMessage.count({
        where: {
          conversationId: b.id,
        },
      }),
    ).toBe(kind === 'send' ? 1 : 0);
  },
);