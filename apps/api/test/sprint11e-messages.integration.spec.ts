import { randomUUID } from 'node:crypto';
import { ClubsService } from '../src/modules/clubs/clubs.service';
import { createClub } from './helpers/notification-fixtures';
import { messagingSuite, student, message } from './helpers/messaging';
const setup = messagingSuite();
type F = Awaited<ReturnType<typeof setup>>;
const archive = (f: F) => f.app.get(ClubsService).archive(f.club.id);
const count = async (
  f: F,
  club = true,
  account = club ? f.admin.id : f.owner.id,
) =>
  (await f.service.unreadCount(account, club ? f.scope : student)).unreadCount;

it('creates without membership and reuses one conversation per student and club', async () => {
  const f = await setup();
  const a = await f.create();
  expect(
    await f.db.membership.count({
      where: { studentId: f.owner.universityStudentId },
    }),
  ).toBe(0);
  expect(await f.create()).toEqual(a);
  const b = await f.create(f.other.id),
    c = await f.create(f.owner.id, (await createClub(f.db, randomUUID())).id);
  expect(new Set([a.id, b.id, c.id]).size).toBe(3);
  expect((await f.service.listConversations(f.owner.id, student)).total).toBe(
    2,
  );
});
it('concurrent first creates all return the one persisted conversation', async () => {
  const f = await setup();
  const results = await Promise.allSettled(
    Array.from({ length: 6 }, () => f.create()),
  );
  expect(
    await f.db.clubConversation.count({ where: { clubId: f.club.id } }),
  ).toBe(1);
  expect(
    results.map((r) =>
      r.status === 'rejected' ? (r.reason.code ?? r.reason.message) : r.status,
    ),
  ).toEqual(Array(6).fill('fulfilled'));
});
it('rejects nonexistent and archived clubs', async () => {
  const f = await setup();
  await expect(f.create(f.owner.id, randomUUID())).rejects.toMatchObject({
    status: 404,
  });
  await archive(f);
  await expect(f.create()).rejects.toMatchObject({ status: 409 });
});
it.each(['SUPERVISOR', 'DEANSHIP'] as const)(
  'rejects unsolicited %s participation',
  async (role) => {
    const f = await setup();
    const a = await f.staff(role);
    await expect(f.create(a.id)).rejects.toMatchObject({ status: 403 });
    await expect(
      f.service.listConversations(a.id, f.scope),
    ).rejects.toMatchObject({ status: 403 });
  },
);
it('keeps empty conversations out of the inbox and rejects club outreach even with a known ID', async () => {
  const f = await setup();
  await f.assign();
  const { id } = await f.create();
  expect(await f.service.listConversations(f.admin.id, f.scope)).toEqual({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
    hasMore: false,
  });
  await expect(f.reply(id)).rejects.toMatchObject({ status: 403 });
  await f.send(id);
  expect((await f.service.listConversations(f.admin.id, f.scope)).total).toBe(
    1,
  );
});
it('stores exact text, internal authors and timestamps without exposing staff identities or creating notifications', async () => {
  const f = await setup();
  await f.assign();
  await f.assign(f.second, 'SECOND_ADMIN');
  const { id } = await f.create();
  const before = await f.db.eventNotification.count();
  const body = 'مرحبا 👋\n<script>hello()</script>\nשלום';
  await f.send(id, body);
  await f.reply(id);
  await f.send(id, 'again');
  await f.reply(id, 'two', f.second.id);
  const rows = await f.db.clubMessage.findMany({
    where: { conversationId: id },
    orderBy: { sequence: 'asc' },
  });
  expect(rows.map((r) => [r.sequence, r.senderAccountId, r.side])).toEqual([
    [1n, f.owner.id, 'STUDENT'],
    [2n, f.admin.id, 'CLUB'],
    [3n, f.owner.id, 'STUDENT'],
    [4n, f.second.id, 'CLUB'],
  ]);
  expect(rows[0].body).toBe(body);
  expect(rows.every((r) => r.createdAt instanceof Date)).toBe(true);
  const history = await f.service.listMessages(f.owner.id, id, student);
  expect(history.items.map((r) => r.body)).toEqual([
    body,
    'reply',
    'again',
    'two',
  ]);
  const json = JSON.stringify([
    history,
    await f.service.listConversations(f.owner.id, student),
  ]);
  for (const value of [f.admin.id, f.second.id, 'senderAccountId'])
    expect(json).not.toContain(value);
  expect(
    (await f.service.listMessages(f.admin.id, id, f.scope)).items[3]
      .senderAccountId,
  ).toBe(f.second.id);
  expect(await f.db.eventNotification.count()).toBe(before);
});
async function denied(f: F, id: string) {
  const {
    service: s,
    admin: { id: a },
    scope: c,
  } = f;
  const results = await Promise.allSettled([
    s.listConversations(a, c),
    s.listMessages(a, id, c),
    s.markRead(a, id, c, '1'),
    s.unreadCount(a, c),
    f.reply(id),
  ]);
  expect(
    results.map((r) => (r.status === 'rejected' ? r.reason.status : 200)),
  ).toEqual([403, 403, 403, 403, 403]);
}
it('rejects unrelated club and forged student ownership across operations', async () => {
  const f = await setup();
  const { id } = await f.create();
  await f.send(id);
  await denied(f, id);
  await f.assign();
  const foreign = await f.create(
    f.other.id,
    (await createClub(f.db, randomUUID())).id,
  );
  for (const [a, c, i] of [
    [f.other.id, student, id],
    [f.admin.id, f.scope, foreign.id],
  ] as const) {
    const s = f.service;
    for (const run of [
      () => s.listMessages(a, i, c),
      () => s.markRead(a, i, c, '0'),
      () => s.sendMessage(a, i, { ...message(), ...c }),
    ])
      await expect(run()).rejects.toMatchObject({ status: 404 });
  }
  expect(await count(f, false, f.other.id)).toBe(0);
});
it('revokes access immediately and transfers history to a replacement', async () => {
  const f = await setup();
  const a = await f.assign();
  const { id } = await f.create();
  await f.send(id);
  await f.reply(id);
  await a.revoke();
  await denied(f, id);
  await f.assign(f.second);
  expect(
    (await f.service.listMessages(f.second.id, id, f.scope)).items,
  ).toHaveLength(2);
  await f.reply(id, 'replacement', f.second.id);
  await archive(f);
  await denied(f, id);
});
it.each([
  'expired membership',
  'ended appointment',
  'disabled account',
  'archived club',
])('enforces canonical admin eligibility for %s', async (reason) => {
  const f = await setup();
  const { seat, membership } = await f.assign();
  const { id } = await f.create();
  await f.send(id);
  if (reason === 'expired membership')
    await f.db.membership.update({
      where: { id: membership.id },
      data: { expiresAt: new Date(Date.now() - 3600000) },
    });
  if (reason === 'ended appointment')
    await f.db.boardAppointment.update({
      where: { id: seat.id },
      data: { endedAt: new Date() },
    });
  if (reason === 'disabled account')
    await f.db.account.update({
      where: { id: f.admin.id },
      data: { status: 'DISABLED' },
    });
  if (reason === 'archived club') await archive(f);
  await expect(
    f.admins.assertCanManageClub(f.club.id, f.admin.id),
  ).rejects.toThrow();
  await denied(f, id);
});
it('rejects disabled student creation and existing access', async () => {
  const f = await setup();
  const { id } = await f.create();
  await f.db.account.update({
    where: { id: f.owner.id },
    data: { status: 'DISABLED' },
  });
  for (const run of [
    () => f.create(),
    () => f.send(id),
    () => f.service.listMessages(f.owner.id, id, student),
    () => count(f, false),
  ])
    await expect(run()).rejects.toMatchObject({ status: 403 });
});
it('deduplicates simultaneous retries and rejects changed content', async () => {
  const f = await setup();
  const { id } = await f.create();
  const dto = message();
  const send = () => f.service.sendMessage(f.owner.id, id, dto);
  const results = await Promise.all(Array.from({ length: 6 }, send));
  expect(new Set(results.map((r) => r.id)).size).toBe(1);
  expect(await send()).toEqual(results[0]);
  await expect(
    f.service.sendMessage(f.owner.id, id, { ...dto, body: 'different' }),
  ).rejects.toMatchObject({ status: 409 });
  expect(await f.db.clubMessage.count({ where: { conversationId: id } })).toBe(
    1,
  );
});
it('serializes concurrent distinct sends and paginates without gaps when a newer message arrives', async () => {
  const f = await setup();
  const { id } = await f.create();
  const sent = await Promise.all(
    Array.from({ length: 9 }, (_, i) => f.send(id, String(i))),
  );
  expect(sent.map((r) => Number(r.sequence)).sort((a, b) => a - b)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9,
  ]);
  let beforeSequence: string | undefined;
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    const page = await f.service.listMessages(f.owner.id, id, {
      ...student,
      beforeSequence,
      limit: 3,
    });
    expect(page.items.map((r) => r.sequence)).toEqual(
      [7, 8, 9].map((n) => String(n - i * 3)),
    );
    seen.push(...page.items.map((r) => r.id));
    expect(page.hasMore).toBe(i < 2);
    beforeSequence = page.nextBeforeSequence ?? undefined;
    if (i === 0) await f.send(id, 'new');
  }
  expect(new Set(seen)).toEqual(new Set(sent.map((r) => r.id)));
});
it('rolls back the sequence and message together when serialization fails after insert', async () => {
  const f = await setup();
  const { id } = await f.create();
  jest
    .spyOn(
      f.service as unknown as { serializeMessage: () => unknown },
      'serializeMessage',
    )
    .mockImplementationOnce(() => {
      throw Error('injected failure');
    });
  await expect(f.send(id)).rejects.toThrow('injected failure');
  expect(await f.db.clubMessage.count({ where: { conversationId: id } })).toBe(
    0,
  );
  expect((await f.send(id)).sequence).toBe('1');
});
it('counts incoming messages per conversation, independent admin and observed prefix', async () => {
  const f = await setup();
  await f.assign();
  await f.assign(f.second, 'SECOND_ADMIN');
  const { id } = await f.create(),
    b = await f.create(f.other.id);
  await f.send(id);
  await f.send(id);
  await f.service.sendMessage(f.other.id, b.id, message());
  expect(await count(f)).toBe(3);
  expect(await count(f, false)).toBe(0);
  await f.reply(id);
  await f.reply(id);
  expect(await count(f)).toBe(3);
  expect(await count(f, false)).toBe(2);
  await f.send(id);
  expect(await count(f, false)).toBe(2);
  const read = (n: string) => f.service.markRead(f.admin.id, id, f.scope, n);
  expect((await read('2')).lastReadSequence).toBe('2');
  expect(await read('1')).toEqual(await read('2'));
  expect(await count(f)).toBe(2);
  expect(await count(f, true, f.second.id)).toBe(4);
  const inbox = await f.service.listConversations(f.admin.id, f.scope);
  expect(inbox.items.map((r) => r.unreadCount)).toEqual([1, 1]);
  await Promise.all(['5', '0', '3', '4'].map(read));
  expect(await count(f)).toBe(1);
  expect((await read('0')).lastReadSequence).toBe('5');
  await f.service.markRead(f.owner.id, id, student, '3');
  expect(await count(f, false)).toBe(1);
  expect(
    (await f.service.listConversations(f.owner.id, student)).items[0]
      .unreadCount,
  ).toBe(1);
});
it('separates student and club cursors when the student administers their own club', async () => {
  const f = await setup();
  await f.assign();
  await f.assign(f.second, 'SECOND_ADMIN');
  const { id } = await f.create(f.admin.id);
  await f.service.sendMessage(f.admin.id, id, message());
  await f.reply(id, 'other admin', f.second.id);
  expect(await count(f)).toBe(1);
  expect(await count(f, false, f.admin.id)).toBe(1);
  await f.service.markRead(f.admin.id, id, f.scope, '2');
  expect(await count(f)).toBe(0);
  expect(await count(f, false, f.admin.id)).toBe(1);
});
it('orders by recent activity with deterministic tie-breaking and accurate metadata', async () => {
  const f = await setup();
  const a = await f.create(),
    b = await f.create(f.owner.id, (await createClub(f.db, randomUUID())).id);
  const tied = new Date(Date.now() - 86400000);
  await f.db.clubConversation.updateMany({
    where: { studentAccountId: f.owner.id },
    data: { updatedAt: tied },
  });
  const list = (page: number) =>
    f.service.listConversations(f.owner.id, { ...student, page, limit: 1 });
  const first = await list(1),
    second = await list(2);
  expect(first).toMatchObject({ page: 1, limit: 1, total: 2, hasMore: true });
  expect(second.hasMore).toBe(false);
  expect([first.items[0].id, second.items[0].id]).toEqual(
    [a.id, b.id].sort().reverse(),
  );
  await f.send(second.items[0].id);
  expect((await list(1)).items[0].id).toBe(second.items[0].id);
});
it('preserves archived student history and acknowledged retries but disallows new sends', async () => {
  const f = await setup();
  const { id } = await f.create();
  const dto = message();
  const sent = await f.service.sendMessage(f.owner.id, id, dto);
  await archive(f);
  expect(await f.service.sendMessage(f.owner.id, id, dto)).toEqual(sent);
  await expect(f.send(id)).rejects.toMatchObject({ status: 409 });
  expect(await f.service.listMessages(f.owner.id, id, student)).toMatchObject({
    readOnly: true,
    items: [sent],
  });
});

it.each(['archive', 'revoke', 'disable'])(
  'serializes a send against concurrent %s after the final authorization read',
  async (change) => {
    const f = await setup();
    const admin = await f.assign();
    const { id } = await f.create();
    await f.send(id);
    // Pause after the second authorization read, without replacing any authorization decision.
    const target = f.service as unknown as {
      authorizedConversation: (...args: unknown[]) => Promise<unknown>;
    };
    const original = target.authorizedConversation.bind(target);
    let calls = 0,
      release!: () => void,
      ready!: () => void;
    const paused = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    jest
      .spyOn(target, 'authorizedConversation')
      .mockImplementation(async (...args) => {
        const row = await original(...args);
        if (++calls === 2) {
          ready();
          await gate;
        }
        return row;
      });
    const send = f.reply(id).then(
      () => 201,
      (e: { status?: number }) => e.status,
    );
    await Promise.race([
      paused,
      send.then(() => {
        throw new Error('send ended before checkpoint');
      }),
    ]);
    const mutate =
      change === 'archive'
        ? archive(f)
        : change === 'revoke'
          ? admin.revoke()
          : f.db.account.update({
              where: { id: f.admin.id },
              data: { status: 'DISABLED' },
            });
    let timer: NodeJS.Timeout | undefined;
    let committedFirst: boolean;
    try {
      committedFirst = await Promise.race([
        mutate.then(() => true),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), 1200);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      release();
    }
    const status = await send;
    await mutate;
    const replies = await f.db.clubMessage.count({
      where: { conversationId: id, side: 'CLUB' },
    });
    if (committedFirst) {
      expect(replies).toBe(0);
      expect([403, 409]).toContain(status);
    } else {
      expect([201, 403, 409]).toContain(status);
      expect(replies).toBe(status === 201 ? 1 : 0);
    }
  },
);
