import { randomUUID } from 'node:crypto';
import request from 'supertest';

import { messagingSuite } from './helpers/messaging';

import {
  ClubGroupMessagingService,
} from '../src/modules/messages/club-group-messaging.service';

const setup = messagingSuite();

type F = Awaited<ReturnType<typeof setup>>;

const STUDENT = 'STUDENT' as const;
const CLUB_ADMIN = 'CLUB_ADMIN' as const;

const studentScope = {
  context: STUDENT,
};

const day = 86400000;

function group(f: F) {
  return f.app.get(ClubGroupMessagingService);
}

function adminScope(f: F) {
  return {
    context: CLUB_ADMIN,
    clubId: f.club.id,
  };
}

function auth(token: string) {
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function membership(
  f: F,
  activatedAt: Date,
  expiresAt: Date,
  person = f.owner,
) {
  return f.db.membership.create({
    data: {
      clubId: f.club.id,
      studentId: person.universityStudentId,
      activatedAt,
      expiresAt,
    },
  });
}

async function activeMembership(
  f: F,
  person = f.owner,
) {
  return membership(
    f,
    new Date(Date.now() - day),
    new Date(Date.now() + 100 * day),
    person,
  );
}

async function sendGroup(
  f: F,
  body = 'Hello',
  accountId = f.admin.id,
  context: 'STUDENT' | 'CLUB_ADMIN' = CLUB_ADMIN,
  clientMessageId = randomUUID(),
) {
  return group(f).sendMessage(
    accountId,
    f.club.id,
    context,
    clientMessageId,
    body,
  );
}

describe('Club group messaging database integration', () => {
  it('denies non-members without creating a conversation', async () => {
    const f = await setup();

    await expect(
      group(f).getConversation(
        f.owner.id,
        f.club.id,
        STUDENT,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    expect(
      await f.db.clubGroupConversation.count({
        where: {
          clubId: f.club.id,
        },
      }),
    ).toBe(0);
  });

  it('automatically discovers groups for active members', async () => {
    const f = await setup();

    expect(
      (await group(f).listGroups(
        f.owner.id,
        STUDENT,
      )).items,
    ).toHaveLength(0);

    await activeMembership(f);

    const inbox = await group(f).listGroups(
      f.owner.id,
      STUDENT,
    );

    expect(inbox.items).toHaveLength(1);

    expect(inbox.items[0]).toMatchObject({
      club: {
        id: f.club.id,
      },
      mode: 'ADMINS_ONLY',
      canSend: false,
      canChangeMode: false,
    });
  });

  it('creates exactly one conversation under concurrent discovery', async () => {
    const f = await setup();

    await activeMembership(f);

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        group(f).getConversation(
          f.owner.id,
          f.club.id,
          STUDENT,
        ),
      ),
    );

    expect(
      new Set(results.map((r) => r.id)).size,
    ).toBe(1);

    expect(
      await f.db.clubGroupConversation.count({
        where: {
          clubId: f.club.id,
        },
      }),
    ).toBe(1);
  });

  it('enforces group mode and preserves existing history', async () => {
    const f = await setup();

    await f.assign();
    await activeMembership(f);

    await sendGroup(f, 'Announcement');

    await expect(
      sendGroup(
        f,
        'Student reply',
        f.owner.id,
        STUDENT,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await group(f).updateMode(
      f.admin.id,
      f.club.id,
      CLUB_ADMIN,
      'EVERYONE',
    );

    await sendGroup(
      f,
      'Student reply',
      f.owner.id,
      STUDENT,
    );

    await group(f).updateMode(
      f.admin.id,
      f.club.id,
      CLUB_ADMIN,
      'ADMINS_ONLY',
    );

    const history = await group(f).listMessages(
      f.owner.id,
      f.club.id,
      STUDENT,
    );

    expect(
      history.items.map((m) => m.body),
    ).toEqual([
      'Announcement',
      'Student reply',
    ]);

    await expect(
      sendGroup(
        f,
        'Another reply',
        f.owner.id,
        STUDENT,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });
  });

  it('excludes history before membership and during membership gaps', async () => {
    const f = await setup();

    await f.assign();

    const now = Date.now();

    await membership(
      f,
      new Date(now - 30 * day),
      new Date(now - 20 * day),
    );

    await membership(
      f,
      new Date(now - 10 * day),
      new Date(now + 30 * day),
    );

    const samples = [
      ['Before joining', 40],
      ['First membership', 25],
      ['Membership gap', 15],
      ['Second membership', 5],
    ] as const;

    for (const [body, daysAgo] of samples) {
      const sent = await sendGroup(f, body);

      await f.db.clubGroupMessage.update({
        where: {
          id: sent.id,
        },
        data: {
          createdAt: new Date(
            now - daysAgo * day,
          ),
        },
      });
    }

    const studentHistory =
      await group(f).listMessages(
        f.owner.id,
        f.club.id,
        STUDENT,
      );

    expect(
      studentHistory.items.map((m) => m.body),
    ).toEqual([
      'First membership',
      'Second membership',
    ]);

    const adminHistory =
      await group(f).listMessages(
        f.admin.id,
        f.club.id,
        CLUB_ADMIN,
      );

    expect(adminHistory.items).toHaveLength(4);

    await expect(
      group(f).markRead(
        f.owner.id,
        f.club.id,
        STUDENT,
        '3',
      ),
    ).rejects.toMatchObject({
      status: 400,
    });
  });

  it('preserves history across continuous membership periods', async () => {
    const f = await setup();

    await f.assign();

    const now = Date.now();
    const boundary = new Date(now - 10 * day);

    await membership(
      f,
      new Date(now - 20 * day),
      boundary,
    );

    await membership(
      f,
      boundary,
      new Date(now + 20 * day),
    );

    const before = await sendGroup(
      f,
      'Before renewal',
    );

    const after = await sendGroup(
      f,
      'At renewal',
    );

    await f.db.clubGroupMessage.update({
      where: {
        id: before.id,
      },
      data: {
        createdAt: new Date(
          boundary.getTime() - 1,
        ),
      },
    });

    await f.db.clubGroupMessage.update({
      where: {
        id: after.id,
      },
      data: {
        createdAt: boundary,
      },
    });

    const history = await group(f).listMessages(
      f.owner.id,
      f.club.id,
      STUDENT,
    );

    expect(
      history.items.map((m) => m.body),
    ).toEqual([
      'Before renewal',
      'At renewal',
    ]);
  });

  it('removes access after membership expires', async () => {
    const f = await setup();

    const period = await activeMembership(f);

    await group(f).getConversation(
      f.owner.id,
      f.club.id,
      STUDENT,
    );

    await f.db.membership.update({
      where: {
        id: period.id,
      },
      data: {
        expiresAt: new Date(
          Date.now() - 1000,
        ),
      },
    });

    await expect(
      group(f).listMessages(
        f.owner.id,
        f.club.id,
        STUDENT,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    expect(
      (await group(f).listGroups(
        f.owner.id,
        STUDENT,
      )).items,
    ).toHaveLength(0);
  });

  it('separates student and administrative read states', async () => {
    const f = await setup();

    await f.assign();
    await activeMembership(f);

    await group(f).updateMode(
      f.admin.id,
      f.club.id,
      CLUB_ADMIN,
      'EVERYONE',
    );

    await sendGroup(
      f,
      'Student message',
      f.owner.id,
      STUDENT,
    );

    const unread = (context: typeof STUDENT | typeof CLUB_ADMIN) =>
      group(f).unreadCount(
        f.admin.id,
        f.club.id,
        context,
      );

    expect(await unread(STUDENT))
      .toMatchObject({ unreadCount: 1 });

    expect(await unread(CLUB_ADMIN))
      .toMatchObject({ unreadCount: 1 });

    await group(f).markRead(
      f.admin.id,
      f.club.id,
      CLUB_ADMIN,
      '1',
    );

    expect(await unread(CLUB_ADMIN))
      .toMatchObject({ unreadCount: 0 });

    expect(await unread(STUDENT))
      .toMatchObject({ unreadCount: 1 });

    await group(f).markRead(
      f.admin.id,
      f.club.id,
      STUDENT,
      '1',
    );

    expect(await unread(STUDENT))
      .toMatchObject({ unreadCount: 0 });
  });

  it('deduplicates concurrent retries', async () => {
    const f = await setup();

    await f.assign();

    const key = randomUUID();

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        sendGroup(
          f,
          'Same message',
          f.admin.id,
          CLUB_ADMIN,
          key,
        ),
      ),
    );

    expect(
      new Set(results.map((r) => r.id)).size,
    ).toBe(1);

    expect(results[0].sequence).toBe('1');

    await expect(
      sendGroup(
        f,
        'Changed message',
        f.admin.id,
        CLUB_ADMIN,
        key,
      ),
    ).rejects.toMatchObject({
      status: 409,
    });
  });

  it('serializes distinct concurrent sends without sequence gaps', async () => {
    const f = await setup();

    await f.assign();

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        sendGroup(f, `Message ${i}`),
      ),
    );

    expect(
      results
        .map((r) => Number(r.sequence))
        .sort((a, b) => a - b),
    ).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);

    const page = await group(f).listMessages(
      f.admin.id,
      f.club.id,
      CLUB_ADMIN,
      undefined,
      3,
    );

    expect(
      page.items.map((m) => m.sequence),
    ).toEqual(['6', '7', '8']);

    expect(page.hasMore).toBe(true);
    expect(page.nextBeforeSequence).toBe('6');
  });

  it('never moves the read cursor backwards under concurrent updates', async () => {
    const f = await setup();

    await f.assign();
    await activeMembership(f);

    for (let i = 0; i < 5; i++) {
      await sendGroup(f, `Message ${i}`);
    }

    await Promise.all(
      ['5', '2', '4', '1', '3'].map(
        (sequence) =>
          group(f).markRead(
            f.owner.id,
            f.club.id,
            STUDENT,
            sequence,
          ),
      ),
    );

    const result =
      await group(f).getConversation(
        f.owner.id,
        f.club.id,
        STUDENT,
      );

    expect(result.lastReadSequence).toBe('5');
    expect(result.unreadCount).toBe(0);
  });

  it('revokes administrative access without removing valid student membership', async () => {
    const f = await setup();

    const assignment = await f.assign();

    await sendGroup(f);

    await assignment.revoke();

    await expect(
      group(f).listMessages(
        f.admin.id,
        f.club.id,
        CLUB_ADMIN,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      group(f).updateMode(
        f.admin.id,
        f.club.id,
        CLUB_ADMIN,
        'EVERYONE',
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    const history = await group(f).listMessages(
      f.admin.id,
      f.club.id,
      STUDENT,
    );

    expect(history.items).toHaveLength(1);
  });

  it('rejects disabled members', async () => {
    const f = await setup();

    await activeMembership(f);

    await f.db.account.update({
      where: {
        id: f.owner.id,
      },
      data: {
        status: 'DISABLED',
      },
    });

    await expect(
      group(f).getConversation(
        f.owner.id,
        f.club.id,
        STUDENT,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe('Expanded messaging HTTP integration', () => {
  it('requires JWT authentication for group endpoints', async () => {
    const f = await setup();

    const api = request(f.app.getHttpServer());

    const root =
      `/club-group-messages/${f.club.id}`;

    await api
      .get('/club-group-messages')
      .expect(401);

    await api.get(root).expect(401);

    await api
      .get(`${root}/messages`)
      .expect(401);

    await api
      .post(`${root}/messages`)
      .expect(401);

    await api
      .patch(`${root}/read`)
      .expect(401);

    await api
      .get(`${root}/unread-count`)
      .expect(401);

    await api
      .patch(`${root}/mode`)
      .expect(401);
  });

  it('validates group scope and protects member-only endpoints', async () => {
    const f = await setup();

    const api = request(f.app.getHttpServer());

    const owner = auth(f.sign(f.owner.id));

    const root =
      `/club-group-messages/${f.club.id}`;

    await api
      .get(root)
      .set(owner)
      .expect(400);

    await api
      .get(root)
      .set(owner)
      .query(studentScope)
      .expect(403);

    await activeMembership(f);

    await api
      .get(root)
      .set(owner)
      .query(studentScope)
      .expect(200)
      .expect(
        'Cache-Control',
        'private, no-store',
      );

    await api
      .get(root)
      .set(owner)
      .query({
        context: CLUB_ADMIN,
      })
      .expect(403);

    await api
      .patch(`${root}/mode`)
      .set(owner)
      .send({
        ...studentScope,
        mode: 'EVERYONE',
      })
      .expect(403);

    await api
      .post(`${root}/messages`)
      .set(owner)
      .send({
        ...studentScope,
        body: '',
        clientMessageId: randomUUID(),
      })
      .expect(400);
  });

  it('sends and reads group messages through real HTTP endpoints', async () => {
    const f = await setup();

    await f.assign();
    await activeMembership(f);

    const api = request(f.app.getHttpServer());

    const owner = auth(f.sign(f.owner.id));
    const admin = auth(f.sign(f.admin.id));

    const root =
      `/club-group-messages/${f.club.id}`;

    const sent = await api
      .post(`${root}/messages`)
      .set(admin)
      .send({
        context: CLUB_ADMIN,
        clientMessageId: randomUUID(),
        body: 'Group announcement',
      })
      .expect(201);

    expect(sent.body.sequence).toBe('1');

    await api
      .get(`${root}/messages`)
      .set(owner)
      .query(studentScope)
      .expect(200);

    await api
      .get(`${root}/unread-count`)
      .set(owner)
      .query(studentScope)
      .expect(200, {
        unreadCount: 1,
      });

    await api
      .patch(`${root}/read`)
      .set(owner)
      .send({
        ...studentScope,
        throughSequence: '1',
      })
      .expect(200);

    await api
      .get(`${root}/unread-count`)
      .set(owner)
      .query(studentScope)
      .expect(200, {
        unreadCount: 0,
      });
  });

  it('requires JWT authentication for private messaging endpoints', async () => {
    const f = await setup();

    const api = request(f.app.getHttpServer());

    const id = randomUUID();

    await api
      .get('/staff-messages/recipients')
      .expect(401);

    await api
      .get('/staff-messages/conversations')
      .expect(401);

    await api
      .post('/staff-messages/conversations')
      .expect(401);

    await api
      .get('/staff-messages/unread-count')
      .expect(401);

    await api
      .get(`/staff-messages/conversations/${id}/messages`)
      .expect(401);

    await api
      .post(`/staff-messages/conversations/${id}/messages`)
      .expect(401);

    await api
      .patch(`/staff-messages/conversations/${id}/read`)
      .expect(401);
  });

  it('enforces private recipient eligibility through HTTP', async () => {
    const f = await setup();

    await f.assign();
    await activeMembership(f);

    const api = request(f.app.getHttpServer());

    const admin = auth(f.sign(f.admin.id));

    const root =
      '/staff-messages/conversations';

    await api
      .post(root)
      .set(admin)
      .send({
        ...adminScope(f),
        recipientAccountId: f.other.id,
        recipientScope: studentScope,
      })
      .expect(403);

    await api
      .post(root)
      .set(admin)
      .send({
        ...adminScope(f),
        recipientAccountId: f.owner.id,
        recipientScope: studentScope,
      })
      .expect(201);

    await api
      .post(root)
      .set(auth(f.sign(f.owner.id)))
      .send({
        ...studentScope,
        recipientAccountId: f.admin.id,
        recipientScope: adminScope(f),
      })
      .expect(403);
  });

  it('isolates private conversations from unrelated accounts', async () => {
    const f = await setup();

    await f.assign();
    await activeMembership(f);

    const api = request(f.app.getHttpServer());

    const root =
      '/staff-messages/conversations';

    const admin = auth(f.sign(f.admin.id));
    const owner = auth(f.sign(f.owner.id));
    const other = auth(f.sign(f.other.id));

    const created = await api
      .post(root)
      .set(admin)
      .send({
        ...adminScope(f),
        recipientAccountId: f.owner.id,
        recipientScope: studentScope,
      })
      .expect(201);

    const id = created.body.id;

    await api
      .post(`${root}/${id}/messages`)
      .set(admin)
      .send({
        ...adminScope(f),
        clientMessageId: randomUUID(),
        body: 'Private message',
      })
      .expect(201);

    await api
      .get(`${root}/${id}/messages`)
      .set(owner)
      .query(studentScope)
      .expect(200);

    await api
      .get(`${root}/${id}/messages`)
      .set(other)
      .query(studentScope)
      .expect(404);

    await api
      .post(`${root}/${id}/messages`)
      .set(other)
      .send({
        ...studentScope,
        clientMessageId: randomUUID(),
        body: 'Unauthorized message',
      })
      .expect(404);

    await api
      .patch(`${root}/${id}/read`)
      .set(other)
      .send({
        ...studentScope,
        throughSequence: '1',
      })
      .expect(404);
  });
});