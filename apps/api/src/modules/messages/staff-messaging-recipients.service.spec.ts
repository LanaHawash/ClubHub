import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import type {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  StaffMessagingAuthorizationService,
  StaffMessagingScope,
} from './staff-messaging-authorization.service';

import {
  StaffMessagingRecipientsService,
} from './staff-messaging-recipients.service';

describe('StaffMessagingRecipientsService', () => {
  const adminScope: StaffMessagingScope = {
    context: 'CLUB_ADMIN',
    clubId: 'club-a',
  };

  const supervisorScope: StaffMessagingScope = {
    context: 'SUPERVISOR',
  };

  const deanshipScope: StaffMessagingScope = {
    context: 'DEANSHIP',
  };

  const findMany = jest.fn();

  const assertContextAccess = jest.fn();

  const assertRecipientAccessForAuthorizedSender =
    jest.fn();

  const tx = {
    account: {
      findMany,
    },
  };

  const transaction = jest.fn();

  const prisma = {
    $transaction: transaction,
  } as unknown as PrismaService;

  const authorization = {
    assertContextAccess,
    assertRecipientAccessForAuthorizedSender,
  } as unknown as StaffMessagingAuthorizationService;

  let service: StaffMessagingRecipientsService;

  function student(
    id: string,
    fullName: string,
  ) {
    return {
      id,
      role: 'STUDENT',

      universityStudent: {
        fullName,
      },

      supervisorProfile: null,

      clubAdminAssignments: [],
    };
  }

  function administrator(
    id: string,
    fullName: string,
  ) {
    return {
      ...student(id, fullName),

      clubAdminAssignments: [
        {
          clubId: 'club-a',

          club: {
            name: 'Engineering Club',
          },
        },
      ],
    };
  }

  beforeEach(() => {
    jest.resetAllMocks();

    transaction.mockImplementation(
      async (callback) => callback(tx),
    );

    assertContextAccess.mockResolvedValue(
      undefined,
    );

    assertRecipientAccessForAuthorizedSender
      .mockResolvedValue(undefined);

    findMany.mockResolvedValue([]);

    service = new StaffMessagingRecipientsService(
      prisma,
      authorization,
    );
  });

  it('rejects student recipient discovery', async () => {
    await expect(
      service.listRecipients(
        'student-a',
        {
          context: 'STUDENT',
        },
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(findMany).not.toHaveBeenCalled();
  });

  it('rejects unauthorized sender contexts', async () => {
    assertContextAccess.mockRejectedValue(
      new ForbiddenException(),
    );

    await expect(
      service.listRecipients(
        'sender',
        adminScope,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(findMany).not.toHaveBeenCalled();
  });

  it('validates the sender only once', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Ahmad'),
      student('student-b', 'Sara'),
    ]);

    await service.listRecipients(
      'sender',
      adminScope,
    );

    expect(assertContextAccess)
      .toHaveBeenCalledTimes(1);

    expect(
      assertRecipientAccessForAuthorizedSender,
    ).toHaveBeenCalledTimes(2);
  });

  it('excludes unauthorized recipients', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Ahmad'),
      student('student-b', 'Sara'),
    ]);

    assertRecipientAccessForAuthorizedSender
      .mockImplementation(
        async (
          _tx,
          _sender,
          _scope,
          recipientId,
        ) => {
          if (recipientId === 'student-b') {
            throw new ForbiddenException();
          }
        },
      );

    const result = await service.listRecipients(
      'sender',
      adminScope,
    );

    expect(result.items).toHaveLength(1);

    expect(result.items[0].accountId)
      .toBe('student-a');
  });

  it('does not hide unexpected database errors', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Ahmad'),
    ]);

    assertRecipientAccessForAuthorizedSender
      .mockRejectedValue(
        new Error('Database failure'),
      );

    await expect(
      service.listRecipients(
        'sender',
        adminScope,
      ),
    ).rejects.toThrow('Database failure');
  });

  it('excludes the sender from candidate queries', async () => {
    await service.listRecipients(
      'sender',
      adminScope,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: {
            not: 'sender',
          },

          status: 'ACTIVE',
        }),
      }),
    );
  });

  it('keeps personal and administrative contexts separate', async () => {
    findMany.mockResolvedValue([
      administrator('admin-a', 'Ahmad'),
    ]);

    const result = await service.listRecipients(
      'sender',
      deanshipScope,
    );

    expect(result.items).toHaveLength(2);

    expect(result.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountId: 'admin-a',

          scope: {
            context: 'STUDENT',
          },
        }),

        expect.objectContaining({
          accountId: 'admin-a',

          scope: {
            context: 'CLUB_ADMIN',
            clubId: 'club-a',
          },
        }),
      ]),
    );
  });

  it('filters matching names without case sensitivity', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Ahmad'),
      student('student-b', 'Sara'),
    ]);

    const result = await service.listRecipients(
      'sender',
      adminScope,
      'AHM',
    );

    expect(result.items).toHaveLength(1);

    expect(result.items[0].displayName)
      .toBe('Ahmad');
  });

  it('applies search conditions in the database', async () => {
    await service.listRecipients(
      'sender',
      adminScope,
      'Ahmad',
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [
            {
              OR: expect.arrayContaining([
                {
                  universityStudent: {
                    is: {
                      fullName: {
                        contains: 'Ahmad',
                        mode: 'insensitive',
                      },
                    },
                  },
                },
              ]),
            },
          ],
        }),
      }),
    );
  });

  it('matches club names only in administrative contexts', async () => {
    findMany.mockResolvedValue([
      administrator('admin-a', 'Ahmad'),
    ]);

    const result = await service.listRecipients(
      'sender',
      deanshipScope,
      'Engineering',
    );

    expect(result.items).toHaveLength(1);

    expect(result.items[0].scope).toEqual({
      context: 'CLUB_ADMIN',
      clubId: 'club-a',
    });
  });

  it('sorts returned recipients by display name', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Sara'),
      student('student-b', 'Ahmad'),
    ]);

    const result = await service.listRecipients(
      'sender',
      adminScope,
    );

    expect(
      result.items.map(
        (item) => item.displayName,
      ),
    ).toEqual([
      'Ahmad',
      'Sara',
    ]);
  });

  it('uses a bounded default account query', async () => {
    await service.listRecipients(
      'sender',
      adminScope,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 51,

        orderBy: {
          id: 'asc',
        },
      }),
    );
  });

  it.each([
    0,
    -1,
    101,
    1.5,
    NaN,
  ])(
    'rejects invalid page size %s',
    async (limit) => {
      await expect(
        service.listRecipients(
          'sender',
          adminScope,
          undefined,
          limit,
        ),
      ).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(findMany)
        .not.toHaveBeenCalled();
    },
  );

  it('returns a continuation cursor', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Ahmad'),
      student('student-b', 'Sara'),
      student('student-c', 'Omar'),
    ]);

    const result = await service.listRecipients(
      'sender',
      adminScope,
      undefined,
      2,
    );

    expect(result.items).toHaveLength(2);

    expect(result.hasMore).toBe(true);

    expect(result.nextCursor)
      .toBe('student-b');
  });

  it('applies the supplied cursor', async () => {
    await service.listRecipients(
      'sender',
      adminScope,
      undefined,
      10,
      'student-b',
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: {
            not: 'sender',
            gt: 'student-b',
          },
        }),

        take: 11,
      }),
    );
  });

  it('returns no cursor for the final page', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Ahmad'),
    ]);

    const result = await service.listRecipients(
      'sender',
      adminScope,
      undefined,
      10,
    );

    expect(result.hasMore).toBe(false);

    expect(result.nextCursor).toBeNull();
  });

  it('preserves pagination when all candidates are rejected', async () => {
    findMany.mockResolvedValue([
      student('student-a', 'Ahmad'),
      student('student-b', 'Sara'),
    ]);

    assertRecipientAccessForAuthorizedSender
      .mockRejectedValue(
        new ForbiddenException(),
      );

    const result = await service.listRecipients(
      'sender',
      adminScope,
      undefined,
      1,
    );

    expect(result.items).toEqual([]);

    expect(result.hasMore).toBe(true);

    expect(result.nextCursor)
      .toBe('student-a');
  });

  it('restricts supervisor candidate discovery to staff relationships', async () => {
    await service.listRecipients(
      'supervisor-a',
      supervisorScope,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            {
              role: 'DEANSHIP',
            },
            {
              role: 'STUDENT',

              clubAdminAssignments: {
                some: {
                  revokedAt: null,

                  club: {
                    status: 'ACTIVE',

                    supervisor: {
                      is: {
                        accountId: 'supervisor-a',
                      },
                    },
                  },
                },
              },
            },
          ],
        }),
      }),
    );
  });
});