import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import {
  AccountRole,
  Prisma,
} from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';

export type AnnouncementAudience = {
  targetAll: boolean;
  roles: AccountRole[];
  facultyIds: string[];
  majorIds: string[];
};

export type AnnouncementViewer = {
  role: AccountRole;
  facultyId: string | null;
  majorId: string | null;
};

@Injectable()
export class AnnouncementAudienceService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async validateAudience(
    audience: AnnouncementAudience,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const hasSpecificTargets =
      audience.roles.length > 0 ||
      audience.facultyIds.length > 0 ||
      audience.majorIds.length > 0;

    if (audience.targetAll && hasSpecificTargets) {
      throw new BadRequestException(
        'Everyone cannot be combined with specific audiences',
      );
    }

    if (!audience.targetAll && !hasSpecificTargets) {
      throw new BadRequestException(
        'At least one announcement audience is required',
      );
    }

    if (
      new Set(audience.roles).size !==
        audience.roles.length ||
      new Set(
        audience.facultyIds.map((id) => id.toLowerCase()),
      ).size !== audience.facultyIds.length ||
      new Set(
        audience.majorIds.map((id) => id.toLowerCase()),
      ).size !== audience.majorIds.length
    ) {
      throw new BadRequestException(
        'Duplicate announcement audiences are not allowed',
      );
    }

    const [facultyCount, majorCount] = await Promise.all([
      db.faculty.count({
        where: {
          id: {
            in: audience.facultyIds,
          },
        },
      }),

      db.major.count({
        where: {
          id: {
            in: audience.majorIds,
          },
        },
      }),
    ]);

    if (facultyCount !== audience.facultyIds.length) {
      throw new BadRequestException(
        'One or more selected faculties do not exist',
      );
    }

    if (majorCount !== audience.majorIds.length) {
      throw new BadRequestException(
        'One or more selected majors do not exist',
      );
    }
  }

   async resolveViewer(
    accountId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<AnnouncementViewer> {
    const account = await db.account.findUnique({
      where: {
        id: accountId,
      },

      select: {
        role: true,
        status: true,

        universityStudent: {
          select: {
            majorId: true,

            major: {
              select: {
                facultyId: true,
              },
            },
          },
        },
      },
    });

    if (!account || account.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'Account unavailable',
      );
    }

    return {
      role: account.role,

      facultyId:
        account.universityStudent?.major.facultyId ??
        null,

      majorId:
        account.universityStudent?.majorId ??
        null,
    };
  }

  buildAudienceFilter(
    viewer: AnnouncementViewer | null,
  ): Prisma.AnnouncementWhereInput {
    // Anonymous visitors see all active public announcements.
    if (!viewer) {
      return {};
    }

    const conditions: Prisma.AnnouncementWhereInput[] = [
      {
        targetAll: true,
      },
      {
        roleTargets: {
          some: {
            role: viewer.role,
          },
        },
      },
    ];

    if (viewer.facultyId) {
      conditions.push({
        facultyTargets: {
          some: {
            facultyId: viewer.facultyId,
          },
        },
      });
    }

    if (viewer.majorId) {
      conditions.push({
        majorTargets: {
          some: {
            majorId: viewer.majorId,
          },
        },
      });
    }

    return {
      OR: conditions,
    };
  }

  buildActiveFilter(
    now: Date,
  ): Prisma.AnnouncementWhereInput {
    return {
      status: 'PUBLISHED',

      publishedAt: {
        lte: now,
      },

      OR: [
        {
          displayUntil: null,
        },
        {
          displayUntil: {
            gt: now,
          },
        },
      ],
    };
  }

  buildPublicFilter(
    viewer: AnnouncementViewer | null,
    now: Date,
  ): Prisma.AnnouncementWhereInput {
    return {
      AND: [
        this.buildActiveFilter(now),
        this.buildAudienceFilter(viewer),
      ],
    };
  }
}