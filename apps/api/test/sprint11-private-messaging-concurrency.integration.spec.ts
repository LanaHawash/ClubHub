import { randomUUID } from 'node:crypto';

import { messagingSuite } from './helpers/messaging';

import {
  StaffMessagingService,
} from '../src/modules/messages/staff-messaging.service';
import {
  StaffMessagingAuthorizationService,
} from '../src/modules/messages/staff-messaging-authorization.service';
const setup = messagingSuite();

type F = Awaited<ReturnType<typeof setup>>;

const studentScope = {
  context: 'STUDENT' as const,
};

function adminScope(f: F) {
  return {
    context: 'CLUB_ADMIN' as const,
    clubId: f.club.id,
  };
}

function staff(f: F) {
  return f.app.get(StaffMessagingService);
}

async function prepare() {
  const f = await setup();

  const assignment = await f.assign();

  await f.db.membership.create({
    data: {
      clubId: f.club.id,
      studentId: f.owner.universityStudentId,
      activatedAt: new Date(
        Date.now() - 86400000,
      ),
      expiresAt: new Date(
        Date.now() + 100 * 86400000,
      ),
    },
  });

  return {
    ...f,
    assignment,
  };
}

async function createConversation(f: F) {
  return staff(f).createConversation(
    f.admin.id,
    adminScope(f),
    f.owner.id,
    studentScope,
  );
}

async function send(
  f: F,
  conversationId: string,
  body = 'Private message',
  clientMessageId: string = randomUUID(),
) {
  return staff(f).sendMessage(
    f.admin.id,
    conversationId,
    adminScope(f),
    clientMessageId,
    body,
  );
}
function deferred() {
  let resolve!: () => void;

  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return {
    promise,
    resolve,
  };
}

describe('Private messaging concurrency integration', () => {
  it('creates exactly one conversation under concurrent requests', async () => {
    const f = await prepare();

    const results = await Promise.all(
      Array.from(
        { length: 6 },
        () => createConversation(f),
      ),
    );

    expect(
      new Set(results.map((r) => r.id)).size,
    ).toBe(1);

    const conversation =
      await f.db.staffConversation.findUniqueOrThrow({
        where: {
          id: results[0].id,
        },
        include: {
          participants: true,
        },
      });

    expect(conversation.participants)
      .toHaveLength(2);

    expect(conversation.lastSequence)
      .toBe(0n);

    expect(
      conversation.participants.map(
        (p) => p.accountId,
      ).sort(),
    ).toEqual(
      [f.admin.id, f.owner.id].sort(),
    );
  });

  it('deduplicates concurrent message retries', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    const key = randomUUID();

    const results = await Promise.all(
      Array.from(
        { length: 6 },
        () => send(
          f,
          conversation.id,
          'Same private message',
          key,
        ),
      ),
    );

    expect(
      new Set(results.map((r) => r.id)).size,
    ).toBe(1);

    expect(results[0].sequence).toBe('1');

    expect(
      await f.db.staffMessage.count({
        where: {
          conversationId: conversation.id,
        },
      }),
    ).toBe(1);
  });

  it('rejects reuse of a message identifier with different content', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    const key = randomUUID();

    await send(
      f,
      conversation.id,
      'Original message',
      key,
    );

    await expect(
      send(
        f,
        conversation.id,
        'Different message',
        key,
      ),
    ).rejects.toMatchObject({
      status: 409,
    });

    const stored =
      await f.db.staffConversation.findUniqueOrThrow({
        where: {
          id: conversation.id,
        },
      });

    expect(stored.lastSequence).toBe(1n);
  });

  it('serializes distinct concurrent sends without sequence gaps', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    const results = await Promise.all(
      Array.from(
        { length: 8 },
        (_, i) => send(
          f,
          conversation.id,
          `Message ${i}`,
        ),
      ),
    );

    expect(
      results
        .map((r) => Number(r.sequence))
        .sort((a, b) => a - b),
    ).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);

    const stored =
      await f.db.staffConversation.findUniqueOrThrow({
        where: {
          id: conversation.id,
        },
      });

    expect(stored.lastSequence).toBe(8n);

    expect(
      await f.db.staffMessage.count({
        where: {
          conversationId: conversation.id,
        },
      }),
    ).toBe(8);
  });

  it('serializes concurrent sends from both participants', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    const results = await Promise.all(
      Array.from(
        { length: 8 },
        (_, i) => {
          if (i % 2 === 0) {
            return send(
              f,
              conversation.id,
              `Admin message ${i}`,
            );
          }

          return staff(f).sendMessage(
            f.owner.id,
            conversation.id,
            studentScope,
            randomUUID(),
            `Student message ${i}`,
          );
        },
      ),
    );

    expect(
      results
        .map((r) => Number(r.sequence))
        .sort((a, b) => a - b),
    ).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);

    expect(
      new Set(
        results.map(
          (r) => r.senderParticipantId,
        ),
      ).size,
    ).toBe(2);

    expect(
      await staff(f).unreadCount(
        f.owner.id,
        studentScope,
      ),
    ).toEqual({
      unreadCount: 4,
    });

    expect(
      await staff(f).unreadCount(
        f.admin.id,
        adminScope(f),
      ),
    ).toEqual({
      unreadCount: 4,
    });
  });

  it('never moves the read cursor backwards under concurrent updates', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    for (let i = 0; i < 5; i++) {
      await send(
        f,
        conversation.id,
        `Message ${i}`,
      );
    }

    await Promise.all(
      ['5', '2', '4', '1', '3'].map(
        (sequence) =>
          staff(f).markRead(
            f.owner.id,
            conversation.id,
            studentScope,
            sequence,
          ),
      ),
    );

    const history =
      await staff(f).listMessages(
        f.owner.id,
        conversation.id,
        studentScope,
      );

    expect(history.lastReadSequence)
      .toBe('5');

    expect(
      await staff(f).unreadCount(
        f.owner.id,
        studentScope,
      ),
    ).toEqual({
      unreadCount: 0,
    });
  });

  it('rejects read cursors beyond conversation history', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    await send(f, conversation.id);

    await expect(
      staff(f).markRead(
        f.owner.id,
        conversation.id,
        studentScope,
        '2',
      ),
    ).rejects.toMatchObject({
      status: 400,
    });

    const history =
      await staff(f).listMessages(
        f.owner.id,
        conversation.id,
        studentScope,
      );

    expect(history.lastReadSequence)
      .toBe('0');
  });

  it('paginates concurrent message history without duplicates', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    await Promise.all(
      Array.from(
        { length: 8 },
        (_, i) => send(
          f,
          conversation.id,
          `Message ${i}`,
        ),
      ),
    );

    const first =
      await staff(f).listMessages(
        f.owner.id,
        conversation.id,
        studentScope,
        undefined,
        3,
      );

    expect(
      first.items.map((m) => m.sequence),
    ).toEqual(['6', '7', '8']);

    expect(first.hasMore).toBe(true);
    expect(first.nextBeforeSequence).toBe('6');

    const second =
      await staff(f).listMessages(
        f.owner.id,
        conversation.id,
        studentScope,
        first.nextBeforeSequence!,
        3,
      );

    expect(
      second.items.map((m) => m.sequence),
    ).toEqual(['3', '4', '5']);

    expect(second.nextBeforeSequence)
      .toBe('3');

    const third =
      await staff(f).listMessages(
        f.owner.id,
        conversation.id,
        studentScope,
        second.nextBeforeSequence!,
        3,
      );

    expect(
      third.items.map((m) => m.sequence),
    ).toEqual(['1', '2']);

    expect(third.hasMore).toBe(false);
    expect(third.nextBeforeSequence)
      .toBeNull();

    expect(
      new Set(
        [
          ...first.items,
          ...second.items,
          ...third.items,
        ].map((m) => m.id),
      ).size,
    ).toBe(8);
  });
});

describe('Private messaging lifecycle integration', () => {
  it('prevents administrative conversations from appearing in the personal inbox', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    await send(f, conversation.id);

    const administrative =
      await staff(f).listConversations(
        f.admin.id,
        adminScope(f),
      );

    const personal =
      await staff(f).listConversations(
        f.admin.id,
        studentScope,
      );

    expect(
      administrative.items.map(
        (item) => item.id,
      ),
    ).toContain(conversation.id);

    expect(
      personal.items.map(
        (item) => item.id,
      ),
    ).not.toContain(conversation.id);

    await expect(
      staff(f).listMessages(
        f.admin.id,
        conversation.id,
        studentScope,
      ),
    ).rejects.toMatchObject({
      status: 404,
    });

    await expect(
      staff(f).sendMessage(
        f.admin.id,
        conversation.id,
        studentScope,
        randomUUID(),
        'Wrong context',
      ),
    ).rejects.toMatchObject({
      status: 404,
    });

    await expect(
      staff(f).markRead(
        f.admin.id,
        conversation.id,
        studentScope,
        '1',
      ),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it('revokes administrative messaging access after assignment removal', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    await send(f, conversation.id);

    await f.assignment.revoke();

    await expect(
      staff(f).listConversations(
        f.admin.id,
        adminScope(f),
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      staff(f).listMessages(
        f.admin.id,
        conversation.id,
        adminScope(f),
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      send(
        f,
        conversation.id,
        'Unauthorized message',
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      staff(f).markRead(
        f.admin.id,
        conversation.id,
        adminScope(f),
        '1',
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      staff(f).unreadCount(
        f.admin.id,
        adminScope(f),
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    expect(
      await f.db.staffMessage.count({
        where: {
          conversationId: conversation.id,
        },
      }),
    ).toBe(1);
  });

  it('denies private messaging access to disabled accounts', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    await send(f, conversation.id);

    await f.db.account.update({
      where: {
        id: f.owner.id,
      },
      data: {
        status: 'DISABLED',
      },
    });

    await expect(
      staff(f).listConversations(
        f.owner.id,
        studentScope,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      staff(f).listMessages(
        f.owner.id,
        conversation.id,
        studentScope,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      staff(f).sendMessage(
        f.owner.id,
        conversation.id,
        studentScope,
        randomUUID(),
        'Disabled account message',
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      staff(f).markRead(
        f.owner.id,
        conversation.id,
        studentScope,
        '1',
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    await expect(
      staff(f).unreadCount(
        f.owner.id,
        studentScope,
      ),
    ).rejects.toMatchObject({
      status: 403,
    });

    expect(
      await f.db.staffMessage.count({
        where: {
          conversationId: conversation.id,
        },
      }),
    ).toBe(1);
  });
});
describe('Private messaging in-flight lifecycle protection', () => {
  it('rejects conversation creation when administrative access is revoked after initial authorization', async () => {
    const f = await prepare();

    const authorization = f.app.get(
      StaffMessagingAuthorizationService,
    );

    const original =
      authorization.assertStaffRecipientAccess
        .bind(authorization);

    const ready = deferred();
    const resume = deferred();

    jest.spyOn(
      authorization,
      'assertStaffRecipientAccess',
    ).mockImplementationOnce(
      async (...args) => {
        await original(...args);

        ready.resolve();

        await resume.promise;
      },
    );

    const operation = createConversation(f);

    const assertion = expect(operation)
      .rejects.toMatchObject({
        status: 403,
      });

    try {
      await Promise.race([
        ready.promise,
        operation.then(() => {
          throw new Error(
            'Operation completed before synchronization.',
          );
        }),
      ]);

      await f.assignment.revoke();
    } finally {
      resume.resolve();
    }

    await assertion;

    expect(
      await f.db.staffConversation.count({
        where: {
          participants: {
            some: {
              accountId: f.admin.id,
              clubId: f.club.id,
            },
          },
        },
      }),
    ).toBe(0);
  });

  it('rejects conversation creation when the recipient is disabled after initial authorization', async () => {
    const f = await prepare();

    const authorization = f.app.get(
      StaffMessagingAuthorizationService,
    );

    const original =
      authorization.assertStaffRecipientAccess
        .bind(authorization);

    const ready = deferred();
    const resume = deferred();

    jest.spyOn(
      authorization,
      'assertStaffRecipientAccess',
    ).mockImplementationOnce(
      async (...args) => {
        await original(...args);

        ready.resolve();

        await resume.promise;
      },
    );

    const operation = createConversation(f);

    const assertion = expect(operation)
      .rejects.toMatchObject({
        status: 403,
      });

    try {
      await Promise.race([
        ready.promise,
        operation.then(() => {
          throw new Error(
            'Operation completed before synchronization.',
          );
        }),
      ]);

      await f.db.account.update({
        where: {
          id: f.owner.id,
        },
        data: {
          status: 'DISABLED',
        },
      });
    } finally {
      resume.resolve();
    }

    await assertion;

    expect(
      await f.db.staffConversation.count({
        where: {
          participants: {
            some: {
              accountId: f.owner.id,
            },
          },
        },
      }),
    ).toBe(0);
  });

  it('rejects an in-flight message when administrative access is revoked', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    const authorization = f.app.get(
      StaffMessagingAuthorizationService,
    );

    const original =
      authorization.assertContextAccess
        .bind(authorization);

    const ready = deferred();
    const resume = deferred();

    jest.spyOn(
      authorization,
      'assertContextAccess',
    ).mockImplementationOnce(
      async (...args) => {
        await original(...args);

        ready.resolve();

        await resume.promise;
      },
    );

    const operation = send(
      f,
      conversation.id,
      'Message during revocation',
    );

    const assertion = expect(operation)
      .rejects.toMatchObject({
        status: 403,
      });

    try {
      await Promise.race([
        ready.promise,
        operation.then(() => {
          throw new Error(
            'Operation completed before synchronization.',
          );
        }),
      ]);

      await f.assignment.revoke();
    } finally {
      resume.resolve();
    }

    await assertion;

    expect(
      await f.db.staffMessage.count({
        where: {
          conversationId: conversation.id,
        },
      }),
    ).toBe(0);

    const stored =
      await f.db.staffConversation.findUniqueOrThrow({
        where: {
          id: conversation.id,
        },
      });

    expect(stored.lastSequence).toBe(0n);
  });

  it('rejects an in-flight read update when the account is disabled', async () => {
    const f = await prepare();

    const conversation =
      await createConversation(f);

    await send(f, conversation.id);

    const authorization = f.app.get(
      StaffMessagingAuthorizationService,
    );

    const original =
      authorization.assertContextAccess
        .bind(authorization);

    const ready = deferred();
    const resume = deferred();

    jest.spyOn(
      authorization,
      'assertContextAccess',
    ).mockImplementationOnce(
      async (...args) => {
        await original(...args);

        ready.resolve();

        await resume.promise;
      },
    );

    const operation = staff(f).markRead(
      f.owner.id,
      conversation.id,
      studentScope,
      '1',
    );

    const assertion = expect(operation)
      .rejects.toMatchObject({
        status: 403,
      });

    try {
      await Promise.race([
        ready.promise,
        operation.then(() => {
          throw new Error(
            'Operation completed before synchronization.',
          );
        }),
      ]);

      await f.db.account.update({
        where: {
          id: f.owner.id,
        },
        data: {
          status: 'DISABLED',
        },
      });
    } finally {
      resume.resolve();
    }

    await assertion;

    const participant =
      await f.db.staffConversationParticipant.findFirstOrThrow({
        where: {
          conversationId: conversation.id,
          accountId: f.owner.id,
          context: 'STUDENT',
        },
      });

    expect(participant.lastReadSequence)
      .toBe(0n);
  });
});