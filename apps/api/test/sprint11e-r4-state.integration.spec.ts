import { randomUUID } from 'node:crypto';
import { BoardAppointmentsService } from '../src/modules/clubs/board-appointments.service';
import { ClubsService } from '../src/modules/clubs/clubs.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { messagingSuite, message, student } from './helpers/messaging';

const setup = messagingSuite();

it.each(['expiration', 'board end', 'revocation', 'disable', 'archive'])(
  'rechecks club sends, retries and reads after %s commits before the lock',
  async (change) => {
    const f = await setup();
    const role = await f.assign();
    const { id } = await f.create();
    await f.send(id);
    const dto = { ...message('pending'), ...f.scope };
    // All three calls must pass initial authorization before changing access.
    const target = f.service as unknown as {
      lockMessagingWrite: (...args: unknown[]) => Promise<void>;
    };
    const lock = target.lockMessagingWrite.bind(target);
    let release!: () => void, ready!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const arrived = new Promise<void>((resolve) => (ready = resolve));
    let waiting = 0;
    jest
      .spyOn(target, 'lockMessagingWrite')
      .mockImplementation(async (...args) => {
        if (++waiting === 3) ready();
        await gate;
        return lock(...args);
      });
    const send = () => f.service.sendMessage(f.admin.id, id, dto);
    const results = Promise.allSettled([
      send(),
      send(),
      f.service.markRead(f.admin.id, id, f.scope, '1'),
    ]);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        arrived,
        new Promise((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error('authorization barrier timed out')),
            3500,
          );
        }),
      ]);
      switch (change) {
        case 'expiration':
          await f.db.membership.update({
            where: { id: role.membership.id },
            data: { expiresAt: new Date(Date.now() - 3600000) },
          });
          break;
        case 'board end':
          await f.app
            .get(BoardAppointmentsService)
            .end(role.seat.id, new Date().toISOString(), f.dean.id);
          break;
        case 'revocation':
          await role.revoke();
          break;
        case 'disable':
          await f.db.account.update({
            where: { id: f.admin.id },
            data: { status: 'DISABLED' },
          });
          break;
        case 'archive':
          await f.app.get(ClubsService).archive(f.club.id);
          break;
      }
    } finally {
      clearTimeout(timeout);
      release();
      await results;
    }
    for (const result of await results)
      expect(result).toMatchObject({
        status: 'rejected',
        reason: { status: 403 },
      });
    const row = await f.db.clubConversation.findUniqueOrThrow({
      where: { id },
      include: { messages: true, readStates: true },
    });
    expect(row.lastSequence).toBe(1n);
    expect(row.messages).toHaveLength(1);
    expect(row.readStates.filter((s) => s.accountId === f.admin.id)).toEqual(
      [],
    );
  },
);

it('keeps the greatest observed cursor when competing reads race a retried reply', async () => {
  const f = await setup();
  await f.assign();
  const { id } = await f.create();
  await f.send(id);
  await f.reply(id);
  await f.reply(id);
  const dto = { ...message('later'), ...f.scope };
  const send = () => f.service.sendMessage(f.admin.id, id, dto);
  const read = (n: string) => f.service.markRead(f.owner.id, id, student, n);
  const [a, b] = await Promise.all([
    send(),
    send(),
    read('3'),
    read('2'),
    read('1'),
  ]);
  expect(a).toEqual(b);
  expect(a.sequence).toBe('4');
  expect(await f.service.unreadCount(f.owner.id, student)).toMatchObject({
    unreadCount: 1,
  });
  expect(
    await f.db.clubConversationReadState.findMany({
      where: { conversationId: id, accountId: f.owner.id },
    }),
  ).toMatchObject([{ lastReadSequence: 3n }]);
});

it('commits one conflicting retry and scopes client IDs by sender, not by side', async () => {
  const f = await setup();
  await f.assign(f.owner);
  await f.assign(f.second, 'SECOND_ADMIN');
  const { id } = await f.create();
  const key = randomUUID();
  const results = await Promise.allSettled(
    ['one', 'two'].map((body) =>
      f.service.sendMessage(f.owner.id, id, message(body, key)),
    ),
  );
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((r) => r.status === 'rejected')).toMatchObject({
    reason: { status: 409 },
  });
  const row = await f.db.clubMessage.findFirstOrThrow({
    where: { conversationId: id },
  });
  const dto = { ...message(row.body, key), ...f.scope };
  await expect(
    f.service.sendMessage(f.owner.id, id, dto),
  ).rejects.toMatchObject({ status: 409 });
  expect((await f.service.sendMessage(f.second.id, id, dto)).sequence).toBe(
    '2',
  );
});

it('keeps notification records and unread counts independent in both directions', async () => {
  const f = await setup();
  await f.assign();
  const { id } = await f.create();
  const n = f.app.get(NotificationsService);
  const owner = f.owner.id;
 await f.db.eventNotification.create({
  data: {
    recipientAccountId: owner,
    context: 'PERSONAL',
    kind: 'TEST',
    title: 'fixture',
    body: 'notice',
    dedupKey: randomUUID(),
  },
});
  const count = await f.db.eventNotification.count();
  const check = async (messages: number, notifications: number) => {
    expect((await f.service.unreadCount(owner, student)).unreadCount).toBe(
      messages,
    );
    expect((await n.listOwnNotifications(owner, {})).unreadCount).toBe(
      notifications,
    );
    expect(await f.db.eventNotification.count()).toBe(count);
  };
  await check(0, 1);
  await f.send(id);
  await f.reply(id);
  await check(1, 1);
  await f.service.markRead(owner, id, student, '2');
  await check(0, 1);
  await f.reply(id);
  await n.markAllOwnNotificationsRead(owner);
  await check(1, 0);
});
