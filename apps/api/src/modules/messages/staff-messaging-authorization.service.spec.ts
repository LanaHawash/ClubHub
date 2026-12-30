import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client';

import type {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  StaffMessagingAuthorizationService,
  StaffMessagingScope,
} from './staff-messaging-authorization.service';

describe('StaffMessagingAuthorizationService', () => {
  const clubId = 'club-a';
  const otherClubId = 'club-b';

  const studentScope: StaffMessagingScope = {
    context: 'STUDENT',
  };

  const adminScope: StaffMessagingScope = {
    context: 'CLUB_ADMIN',
    clubId,
  };

  const otherAdminScope: StaffMessagingScope = {
    context: 'CLUB_ADMIN',
    clubId: otherClubId,
  };

  const supervisorScope: StaffMessagingScope = {
    context: 'SUPERVISOR',
  };

  const deanshipScope: StaffMessagingScope = {
    context: 'DEANSHIP',
  };

  const accounts: Record<
    string,
    {
      id: string;
      role: string;
      status: string;
    }
  > = {
    student: {
      id: 'student',
      role: 'STUDENT',
      status: 'ACTIVE',
    },

    admin: {
      id: 'admin',
      role: 'STUDENT',
      status: 'ACTIVE',
    },

    otherAdmin: {
      id: 'otherAdmin',
      role: 'STUDENT',
      status: 'ACTIVE',
    },

    supervisor: {
      id: 'supervisor',
      role: 'SUPERVISOR',
      status: 'ACTIVE',
    },

    deanship: {
      id: 'deanship',
      role: 'DEANSHIP',
      status: 'ACTIVE',
    },

    disabled: {
      id: 'disabled',
      role: 'STUDENT',
      status: 'DISABLED',
    },
  };

  const findUnique = jest.fn();
  const findParticipatingStudent = jest.fn();
  const findClub = jest.fn();
  const assertCanManageClub = jest.fn();

  const tx = {
    account: {
      findUnique,
      findFirst: findParticipatingStudent,
    },

    club: {
      findFirst: findClub,
    },
  } as unknown as Prisma.TransactionClient;

  const assignments = {
    assertCanManageClub,
  } as unknown as ClubAdminAssignmentsService;

  let service: StaffMessagingAuthorizationService;

  beforeEach(() => {
    jest.resetAllMocks();

    service = new StaffMessagingAuthorizationService(
      assignments,
    );

    findUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        accounts[where.id] ?? null,
    );

    findParticipatingStudent.mockResolvedValue(null);

    findClub.mockResolvedValue(null);

    assertCanManageClub.mockImplementation(
      async (
        requestedClubId: string,
        accountId: string,
      ) => {
        const allowed =
          (
            accountId === 'admin' &&
            requestedClubId === clubId
          ) ||
          (
            accountId === 'otherAdmin' &&
            requestedClubId === otherClubId
          );

        if (!allowed) {
          throw new ForbiddenException(
            'Administrator access denied.',
          );
        }
      },
    );
  });

  describe('context authorization', () => {
    it('allows an active student context', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'student',
          studentScope,
        ),
      ).resolves.toBeUndefined();
    });

    it('allows an effective administrator', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'admin',
          adminScope,
        ),
      ).resolves.toBeUndefined();

      expect(assertCanManageClub)
        .toHaveBeenCalledWith(
          clubId,
          'admin',
          tx,
        );
    });

    it('rejects unauthorized administrator access', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'student',
          adminScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects administrator access to another club', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'admin',
          otherAdminScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects administrator context without a club', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'admin',
          {
            context: 'CLUB_ADMIN',
          },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects club scope in personal student context', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'student',
          {
            context: 'STUDENT',
            clubId,
          },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a disabled account', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'disabled',
          studentScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a nonexistent account', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'missing',
          studentScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a student impersonating a supervisor', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'student',
          supervisorScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a student impersonating Deanship', async () => {
      await expect(
        service.assertContextAccess(
          tx,
          'student',
          deanshipScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('conversation initiation', () => {
    it('allows an administrator to contact a participating student', async () => {
      findParticipatingStudent.mockResolvedValue({
        id: 'student',
      });

      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'student',
          studentScope,
        ),
      ).resolves.toBeUndefined();

      expect(findParticipatingStudent)
        .toHaveBeenCalledTimes(1);
    });

    it('rejects an unrelated student', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'student',
          studentScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows an administrator to contact the assigned supervisor', async () => {
      findClub.mockResolvedValue({
        id: clubId,
      });

      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'supervisor',
          supervisorScope,
        ),
      ).resolves.toBeUndefined();
    });

    it('rejects an unrelated supervisor', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'supervisor',
          supervisorScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows an administrator to contact Deanship', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'deanship',
          deanshipScope,
        ),
      ).resolves.toBeUndefined();
    });

    it('rejects an administrator from another club', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'otherAdmin',
          otherAdminScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows a supervisor to contact an assigned administrator', async () => {
      findClub.mockResolvedValue({
        id: clubId,
      });

      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'supervisor',
          supervisorScope,
          'admin',
          adminScope,
        ),
      ).resolves.toBeUndefined();
    });

    it('rejects a supervisor contacting an unrelated administrator', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'supervisor',
          supervisorScope,
          'otherAdmin',
          otherAdminScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a supervisor initiating a student conversation', async () => {
      findParticipatingStudent.mockResolvedValue({
        id: 'student',
      });

      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'supervisor',
          supervisorScope,
          'student',
          studentScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(findParticipatingStudent)
        .not.toHaveBeenCalled();
    });

    it('allows a supervisor to contact Deanship', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'supervisor',
          supervisorScope,
          'deanship',
          deanshipScope,
        ),
      ).resolves.toBeUndefined();
    });

    it.each([
      ['student', studentScope],
      ['admin', adminScope],
      ['supervisor', supervisorScope],
    ] as const)(
      'allows Deanship to contact %s',
      async (recipientId, recipientScope) => {
        await expect(
          service.assertStaffRecipientAccess(
            tx,
            'deanship',
            deanshipScope,
            recipientId,
            recipientScope,
          ),
        ).resolves.toBeUndefined();
      },
    );

    it('rejects student-initiated staff conversations', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'student',
          studentScope,
          'admin',
          adminScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects conversations with the same account across contexts', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'admin',
          studentScope,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects self-conversations regardless of ID casing', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'admin',
          adminScope,
          'ADMIN',
          studentScope,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a disabled recipient even for Deanship', async () => {
      await expect(
        service.assertStaffRecipientAccess(
          tx,
          'deanship',
          deanshipScope,
          'disabled',
          studentScope,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});