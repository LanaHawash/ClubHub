import {
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { jest } from '@jest/globals';

import {
  AccountRole,
  AccountStatus,
} from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';

import { ClubAdminAssignmentsService } from './club-admin-assignments.service';

import { ClubMembersService } from './club-members.service';

describe('ClubMembersService - Sprint 7', () => {
  let service: ClubMembersService;

  const now = new Date('2026-11-29T12:00:00Z');

  const prismaMock = {
    account: {
      findUnique: jest.fn(),
    },

    club: {
      findUnique: jest.fn(),

      findFirst: jest.fn(),
    },

    universityStudent: {
      findMany: jest.fn(),
    },

    $queryRaw: jest.fn(),
  };

  const adminAssignmentsMock = {
    assertCanManageClub: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();

    service = new ClubMembersService(
      prismaMock as unknown as PrismaService,

      adminAssignmentsMock as unknown as ClubAdminAssignmentsService,
    );

    prismaMock.$queryRaw.mockResolvedValue(
      [{ now }] as never,
    );

    prismaMock.universityStudent.findMany.mockResolvedValue(
      [] as never,
    );

    prismaMock.club.findUnique.mockResolvedValue(
      { id: 'club-1' } as never,
    );

    prismaMock.club.findFirst.mockResolvedValue(
      { id: 'club-1' } as never,
    );

    adminAssignmentsMock.assertCanManageClub.mockResolvedValue(
      { id: 'assignment-1' } as never,
    );
  });

  function mockAccount(
    role: AccountRole,

    status: AccountStatus = AccountStatus.ACTIVE,
  ) {
    prismaMock.account.findUnique.mockResolvedValue({
      role,

      status,

      supervisorProfile:
        role === AccountRole.SUPERVISOR
          ? { id: 'supervisor-1' }
          : null,
    } as never);
  }

  describe('Club administrator authorization', () => {
    it('allows an authorized club administrator', async () => {
      mockAccount(AccountRole.STUDENT);

      const result = await service.getClubMembers(
        'club-1',
        'student-account',
      );

      expect(result.clubId).toBe('club-1');

      expect(
        adminAssignmentsMock.assertCanManageClub,
      ).toHaveBeenCalledTimes(2);

      expect(
        adminAssignmentsMock.assertCanManageClub,
      ).toHaveBeenCalledWith(
        'club-1',
        'student-account',
      );
    });

    it('rejects an ordinary student without an administrator assignment', async () => {
      mockAccount(AccountRole.STUDENT);

      adminAssignmentsMock.assertCanManageClub.mockRejectedValue(
        new ForbiddenException() as never,
      );

      await expect(
        service.getClubMembers(
          'club-1',
          'student-account',
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(
        prismaMock.universityStudent.findMany,
      ).not.toHaveBeenCalled();
    });

    it('rejects access when the administrator assignment is revoked during retrieval', async () => {
      mockAccount(AccountRole.STUDENT);

      adminAssignmentsMock.assertCanManageClub
        .mockResolvedValueOnce(
          { id: 'assignment-1' } as never,
        )
        .mockRejectedValueOnce(
          new ForbiddenException() as never,
        );

      await expect(
        service.getClubMembers(
          'club-1',
          'student-account',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Supervisor authorization', () => {
    it('allows a supervisor to view an assigned club', async () => {
      mockAccount(AccountRole.SUPERVISOR);

      const result = await service.getClubMembers(
        'club-1',
        'supervisor-account',
      );

      expect(result.clubId).toBe('club-1');

      expect(
        prismaMock.club.findFirst,
      ).toHaveBeenCalledWith({
        where: {
          id: 'club-1',

          supervisorId: 'supervisor-1',
        },

        select: {
          id: true,
        },
      });

      expect(
        adminAssignmentsMock.assertCanManageClub,
      ).not.toHaveBeenCalled();
    });

    it('rejects access to an unrelated club', async () => {
      mockAccount(AccountRole.SUPERVISOR);

      prismaMock.club.findFirst.mockResolvedValue(
        null as never,
      );

      await expect(
        service.getClubMembers(
          'unrelated-club',
          'supervisor-account',
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(
        prismaMock.universityStudent.findMany,
      ).not.toHaveBeenCalled();
    });

    it('rejects access if the supervisor is reassigned during retrieval', async () => {
      mockAccount(AccountRole.SUPERVISOR);

      prismaMock.club.findFirst
        .mockResolvedValueOnce(
          { id: 'club-1' } as never,
        )
        .mockResolvedValueOnce(
          null as never,
        );

      await expect(
        service.getClubMembers(
          'club-1',
          'supervisor-account',
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(
        prismaMock.club.findFirst,
      ).toHaveBeenCalledTimes(2);
    });

    it('rejects a supervisor without a supervisor profile', async () => {
      prismaMock.account.findUnique.mockResolvedValue({
        role: AccountRole.SUPERVISOR,

        status: AccountStatus.ACTIVE,

        supervisorProfile: null,
      } as never);

      await expect(
        service.getClubMembers(
          'club-1',
          'supervisor-account',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Deanship authorization', () => {
    it('allows Deanship to view an existing club', async () => {
      mockAccount(AccountRole.DEANSHIP);

      const result = await service.getClubMembers(
        'club-1',
        'deanship-account',
      );

      expect(result.clubId).toBe('club-1');

      expect(
        prismaMock.club.findUnique,
      ).toHaveBeenCalledTimes(2);

      expect(
        adminAssignmentsMock.assertCanManageClub,
      ).not.toHaveBeenCalled();
    });

    it('returns not found for a nonexistent club', async () => {
      mockAccount(AccountRole.DEANSHIP);

      prismaMock.club.findUnique.mockResolvedValue(
        null as never,
      );

      await expect(
        service.getClubMembers(
          'missing-club',
          'deanship-account',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('Account restrictions', () => {
    it('rejects an unknown account', async () => {
      prismaMock.account.findUnique.mockResolvedValue(
        null as never,
      );

      await expect(
        service.getClubMembers(
          'club-1',
          'unknown-account',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it.each([
      AccountRole.STUDENT,
      AccountRole.SUPERVISOR,
      AccountRole.DEANSHIP,
    ])('rejects inactive accounts with role %s', async role => {
      prismaMock.account.findUnique.mockResolvedValue({
        role,

        status: 'INACTIVE',

        supervisorProfile: null,
      } as never);

      await expect(
        service.getClubMembers(
          'club-1',
          'inactive-account',
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(
        prismaMock.universityStudent.findMany,
      ).not.toHaveBeenCalled();
    });
  });

  describe('Membership retrieval', () => {
    it('returns zero statistics for a club without members', async () => {
      mockAccount(AccountRole.DEANSHIP);

      const result = await service.getClubMembers(
        'club-1',
        'deanship-account',
      );

      expect(result.members).toEqual([]);

      expect(result.stats).toEqual({
        totalMembers: 0,

        activeMembers: 0,

        upcomingMembers: 0,

        expiredMembers: 0,
      });
    });
  });
});