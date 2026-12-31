import { ForbiddenException } from '@nestjs/common';

import type {
  Prisma,
} from '../../generated/prisma/client';

import type {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  ClubGroupMessagingAuthorizationService,
  AuthorizedClubGroupAccess,
} from './club-group-messaging-authorization.service';

describe('ClubGroupMessagingAuthorizationService', () => {
  const accountId = 'account-1';
  const studentId = 'student-1';
  const clubId = 'club-1';

  const now = new Date('2026-12-31T10:00:00Z');

  const activePeriod = {
    activatedAt: new Date('2026-12-01T00:00:00Z'),
    expiresAt: new Date('2027-06-01T00:00:00Z'),
  };

  const expiredPeriod = {
    activatedAt: new Date('2026-01-01T00:00:00Z'),
    expiresAt: new Date('2026-06-01T00:00:00Z'),
  };

  const account = {
    id: accountId,
    role: 'STUDENT',
    status: 'ACTIVE',
    universityStudentId: studentId,
  };

  const findAccount = jest.fn();
  const findClub = jest.fn();
  const findMemberships = jest.fn();
  const assertCanManageClub = jest.fn();

  const tx = {
    account: {
      findUnique: findAccount,
    },

    club: {
      findFirst: findClub,
    },

    membership: {
      findMany: findMemberships,
    },
  } as unknown as Prisma.TransactionClient;

  let service: ClubGroupMessagingAuthorizationService;

  beforeEach(() => {
    jest.resetAllMocks();

    findAccount.mockResolvedValue(account);

    findClub.mockResolvedValue({
      id: clubId,
    });

    findMemberships.mockResolvedValue([
      activePeriod,
    ]);

    assertCanManageClub.mockResolvedValue({
      id: 'assignment-1',
    });

    service =
      new ClubGroupMessagingAuthorizationService({
        assertCanManageClub,
      } as unknown as ClubAdminAssignmentsService);
  });

  function studentAccess() {
    return service.assertAccess(
      tx,
      accountId,
      clubId,
      'STUDENT',
      now,
    );
  }

  function adminAccess() {
    return service.assertAccess(
      tx,
      accountId,
      clubId,
      'CLUB_ADMIN',
      now,
    );
  }

  describe('account authorization', () => {
    it('rejects a missing account', async () => {
      findAccount.mockResolvedValue(null);

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a disabled account', async () => {
      findAccount.mockResolvedValue({
        ...account,
        status: 'DISABLED',
      });

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it.each([
      'SUPERVISOR',
      'DEANSHIP',
      'CLUB',
    ])('rejects the %s account role', async (role) => {
      findAccount.mockResolvedValue({
        ...account,
        role,
      });

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);

      await expect(adminAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a student without a student identity', async () => {
      findAccount.mockResolvedValue({
        ...account,
        universityStudentId: null,
      });

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects an unavailable club', async () => {
      findClub.mockResolvedValue(null);

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);

      await expect(adminAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('student membership authorization', () => {
    it('allows a student with active membership', async () => {
      await expect(studentAccess()).resolves.toEqual({
        accountId,
        clubId,
        context: 'STUDENT',
        membershipPeriods: [activePeriod],
      });
    });

    it('rejects a student without membership', async () => {
      findMemberships.mockResolvedValue([]);

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a student with only expired membership', async () => {
      findMemberships.mockResolvedValue([
        expiredPeriod,
      ]);

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects membership at its exact expiration time', async () => {
      findMemberships.mockResolvedValue([
        {
          ...activePeriod,
          expiresAt: now,
        },
      ]);

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows membership at its exact activation time', async () => {
      findMemberships.mockResolvedValue([
        {
          ...activePeriod,
          activatedAt: now,
        },
      ]);

      await expect(studentAccess()).resolves.toMatchObject({
        accountId,
        clubId,
        context: 'STUDENT',
      });
    });

    it('rejects membership that has not started', async () => {
      findMemberships.mockResolvedValue([
        {
          activatedAt:
            new Date('2027-01-01T00:00:00Z'),

          expiresAt:
            new Date('2027-06-01T00:00:00Z'),
        },
      ]);

      await expect(studentAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('queries membership for the correct student and club', async () => {
      await studentAccess();

      expect(findMemberships).toHaveBeenCalledWith({
        where: {
          studentId,
          clubId,

          activatedAt: {
            lte: now,
          },
        },

        select: {
          activatedAt: true,
          expiresAt: true,
        },

        orderBy: {
          activatedAt: 'asc',
        },
      });
    });

    it('retains previous membership periods after renewal', async () => {
      findMemberships.mockResolvedValue([
        expiredPeriod,
        activePeriod,
      ]);

      const access = await studentAccess();

      expect(access.membershipPeriods).toEqual([
        expiredPeriod,
        activePeriod,
      ]);
    });

    it('does not use administrator privileges in student context', async () => {
      await studentAccess();

      expect(assertCanManageClub)
        .not.toHaveBeenCalled();
    });
  });

  describe('administrator authorization', () => {
    it('delegates to existing club administrator authorization', async () => {
      await adminAccess();

      expect(assertCanManageClub)
        .toHaveBeenCalledWith(
          clubId,
          accountId,
          tx,
        );
    });

    it('returns administrative context', async () => {
      await expect(adminAccess()).resolves.toEqual({
        accountId,
        clubId,
        context: 'CLUB_ADMIN',
        membershipPeriods: [],
      });
    });

    it('rejects an unauthorized administrator', async () => {
      assertCanManageClub.mockRejectedValue(
        new ForbiddenException(),
      );

      await expect(adminAccess())
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('does not substitute student membership for administrator authority', async () => {
      assertCanManageClub.mockRejectedValue(
        new ForbiddenException(),
      );

      await expect(adminAccess())
        .rejects.toBeInstanceOf(ForbiddenException);

      expect(findMemberships)
        .not.toHaveBeenCalled();
    });
  });

  describe('message sending permissions', () => {
    const student: AuthorizedClubGroupAccess = {
      accountId,
      clubId,
      context: 'STUDENT',
      membershipPeriods: [activePeriod],
    };

    const admin: AuthorizedClubGroupAccess = {
      accountId,
      clubId,
      context: 'CLUB_ADMIN',
      membershipPeriods: [],
    };

    it('allows students to send in EVERYONE mode', () => {
      expect(() =>
        service.assertCanSend(student, 'EVERYONE'),
      ).not.toThrow();
    });

    it('rejects students sending in ADMINS_ONLY mode', () => {
      expect(() =>
        service.assertCanSend(student, 'ADMINS_ONLY'),
      ).toThrow(ForbiddenException);
    });

    it.each([
      'EVERYONE',
      'ADMINS_ONLY',
    ] as const)('allows administrators to send in %s mode', (mode) => {
      expect(() =>
        service.assertCanSend(admin, mode),
      ).not.toThrow();
    });

    it('rejects students changing group mode', () => {
      expect(() =>
        service.assertCanChangeMode(student),
      ).toThrow(ForbiddenException);
    });

    it('allows administrators to change group mode', () => {
      expect(() =>
        service.assertCanChangeMode(admin),
      ).not.toThrow();
    });
  });

  describe('historical message visibility', () => {
    it('restricts student history to membership dates', async () => {
      const access = await studentAccess();

      expect(
        service.buildHistoryFilter(access),
      ).toEqual({
        OR: [
          {
            createdAt: {
              gte: activePeriod.activatedAt,
              lt: activePeriod.expiresAt,
            },
          },
        ],
      });
    });

    it('preserves historical periods without including the renewal gap', async () => {
      findMemberships.mockResolvedValue([
        expiredPeriod,
        activePeriod,
      ]);

      const access = await studentAccess();

      expect(
        service.buildHistoryFilter(access),
      ).toEqual({
        OR: [
          {
            createdAt: {
              gte: expiredPeriod.activatedAt,
              lt: expiredPeriod.expiresAt,
            },
          },

          {
            createdAt: {
              gte: activePeriod.activatedAt,
              lt: activePeriod.expiresAt,
            },
          },
        ],
      });
    });

    it('preserves continuous membership coverage', async () => {
      const renewalPeriod = {
        activatedAt: activePeriod.expiresAt,

        expiresAt:
          new Date('2027-12-01T00:00:00Z'),
      };

      findMemberships.mockResolvedValue([
        activePeriod,
        renewalPeriod,
      ]);

      const access = await service.assertAccess(
        tx,
        accountId,
        clubId,
        'STUDENT',
        new Date('2027-07-01T00:00:00Z'),
      );

      expect(
        service.buildHistoryFilter(access),
      ).toEqual({
        OR: [
          {
            createdAt: {
              gte: activePeriod.activatedAt,
              lt: activePeriod.expiresAt,
            },
          },

          {
            createdAt: {
              gte: renewalPeriod.activatedAt,
              lt: renewalPeriod.expiresAt,
            },
          },
        ],
      });
    });

    it('allows authorized administrators to view full group history', async () => {
      const access = await adminAccess();

      expect(
        service.buildHistoryFilter(access),
      ).toEqual({});
    });
  });
});