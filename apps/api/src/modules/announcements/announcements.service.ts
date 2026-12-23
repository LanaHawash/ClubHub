import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import {
  AnnouncementStatus,
  Prisma,
} from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';

import {
  AnnouncementAudienceService,
  AnnouncementAudience,
} from './announcement-audience.service';

import {
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
  AnnouncementPaginationDto,
  AnnouncementManagementQueryDto,
} from './dto/announcements.dto';

const announcementInclude = {
  roleTargets: true,

  facultyTargets: {
    include: {
      faculty: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  majorTargets: {
    include: {
      major: {
        select: {
          id: true,
          name: true,
          facultyId: true,
        },
      },
    },
  },

  nextAnnouncement: {
    select: {
      id: true,
      status: true,
    },
  },
} satisfies Prisma.AnnouncementInclude;

type ManagedAnnouncement =
  Prisma.AnnouncementGetPayload<{
    include: typeof announcementInclude;
  }>;

const publicSelect = {
  id: true,
  title: true,
  content: true,
  category: true,
  priority: true,
  linkUrl: true,
  publishedAt: true,
  displayUntil: true,
} satisfies Prisma.AnnouncementSelect;

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audienceService:
      AnnouncementAudienceService,
  ) {}

  private async assertDeanship(
    db: Prisma.TransactionClient,
    accountId: string,
    lock = false,
  ): Promise<void> {
    if (lock) {
      await db.$queryRaw`
        SELECT "id"
        FROM "Account"
        WHERE "id" = ${accountId}::uuid
        FOR UPDATE
      `;
    }

    const account = await db.account.findUnique({
      where: { id: accountId },

      select: {
        role: true,
        status: true,
      },
    });

    if (!account || account.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'Account unavailable',
      );
    }

    if (account.role !== 'DEANSHIP') {
      throw new ForbiddenException(
        'Only Deanship can manage announcements',
      );
    }
  }

  private async getAnnouncement(
    db: Prisma.TransactionClient,
    id: string,
  ): Promise<ManagedAnnouncement> {
    const announcement =
      await db.announcement.findUnique({
        where: { id },
        include: announcementInclude,
      });

    if (!announcement) {
      throw new NotFoundException(
        'Announcement not found',
      );
    }

    return announcement;
  }

  private async lockAnnouncement(
    db: Prisma.TransactionClient,
    id: string,
  ): Promise<ManagedAnnouncement> {
    await db.$queryRaw`
      SELECT "id"
      FROM "Announcement"
      WHERE "id" = ${id}::uuid
      FOR UPDATE
    `;

    return this.getAnnouncement(db, id);
  }

  private assertDraft(
    announcement: ManagedAnnouncement,
  ): void {
    if (announcement.status !== 'DRAFT') {
      throw new ConflictException(
        'Only draft announcements can be modified',
      );
    }
  }

  private readAudience(
    announcement: ManagedAnnouncement,
  ): AnnouncementAudience {
    return {
      targetAll: announcement.targetAll,

      roles: announcement.roleTargets.map(
        (target) => target.role,
      ),

      facultyIds: announcement.facultyTargets.map(
        (target) => target.facultyId,
      ),

      majorIds: announcement.majorTargets.map(
        (target) => target.majorId,
      ),
    };
  }

  private createAudience(
    dto: CreateAnnouncementDto,
  ): AnnouncementAudience {
    return {
      targetAll: dto.targetAll,
      roles: dto.roles ?? [],
      facultyIds: dto.facultyIds ?? [],
      majorIds: dto.majorIds ?? [],
    };
  }

  private mergeAudience(
    announcement: ManagedAnnouncement,
    dto: UpdateAnnouncementDto,
  ): AnnouncementAudience {
    const existing = this.readAudience(announcement);

    return {
      targetAll:
        dto.targetAll ?? existing.targetAll,

      roles:
        dto.roles ?? existing.roles,

      facultyIds:
        dto.facultyIds ?? existing.facultyIds,

      majorIds:
        dto.majorIds ?? existing.majorIds,
    };
  }

  private parseDisplayUntil(
    value: string | null | undefined,
  ): Date | null {
    if (value === null || value === undefined) {
      return null;
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
      throw new BadRequestException(
        'Invalid announcement expiration date',
      );
    }

    return date;
  }

  private validateExpiration(
    displayUntil: Date | null,
    now: Date,
  ): void {
    if (
      displayUntil &&
      displayUntil.getTime() <= now.getTime()
    ) {
      throw new BadRequestException(
        'Display-until must be in the future',
      );
    }
  }

   private normalizeLink(
    value: string | null | undefined,
  ): string | null {
    if (value === null || value === undefined) {
      return null;
    }

    if (typeof value !== 'string') {
      throw new BadRequestException(
        'Invalid announcement link',
      );
    }

    if (/[\u0000-\u001F\u007F-\u009F]/u.test(value)) {
      throw new BadRequestException(
        'Announcement links must not contain control characters',
      );
    }

    let url: URL;

    try {
      url = new URL(value.trim());
    } catch {
      throw new BadRequestException(
        'Invalid announcement link',
      );
    }

    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      throw new BadRequestException(
        'Announcement links must use HTTP or HTTPS without credentials',
      );
    }

    if (url.href.length > 2048) {
      throw new BadRequestException(
        'Announcement link is too long',
      );
    }

    return url.href;
  }

  private async replaceAudience(
    db: Prisma.TransactionClient,
    announcementId: string,
    audience: AnnouncementAudience,
  ): Promise<void> {
    await db.announcementRoleTarget.deleteMany({
      where: { announcementId },
    });

    await db.announcementFacultyTarget.deleteMany({
      where: { announcementId },
    });

    await db.announcementMajorTarget.deleteMany({
      where: { announcementId },
    });

    if (audience.roles.length > 0) {
      await db.announcementRoleTarget.createMany({
        data: audience.roles.map((role) => ({
          announcementId,
          role,
        })),
      });
    }

    if (audience.facultyIds.length > 0) {
      await db.announcementFacultyTarget.createMany({
        data: audience.facultyIds.map((facultyId) => ({
          announcementId,
          facultyId,
        })),
      });
    }

    if (audience.majorIds.length > 0) {
      await db.announcementMajorTarget.createMany({
        data: audience.majorIds.map((majorId) => ({
          announcementId,
          majorId,
        })),
      });
    }
  }

  private serializeManagement(
    announcement: ManagedAnnouncement,
    now = new Date(),
  ) {
    const isExpired =
      announcement.status === 'PUBLISHED' &&
      announcement.displayUntil !== null &&
      announcement.displayUntil.getTime() <=
        now.getTime();

    return {
      id: announcement.id,
      title: announcement.title,
      content: announcement.content,
      category: announcement.category,
      priority: announcement.priority,
      status: announcement.status,

      effectiveStatus: isExpired
        ? 'EXPIRED'
        : announcement.status,

      linkUrl: announcement.linkUrl,
      targetAll: announcement.targetAll,

      roles: announcement.roleTargets.map(
        (target) => target.role,
      ),

      faculties: announcement.facultyTargets.map(
        (target) => target.faculty,
      ),

      majors: announcement.majorTargets.map(
        (target) => target.major,
      ),

      createdByAccountId:
        announcement.createdByAccountId,

      publishedByAccountId:
        announcement.publishedByAccountId,

      withdrawnByAccountId:
        announcement.withdrawnByAccountId,

      publishedAt: announcement.publishedAt,
      displayUntil: announcement.displayUntil,
      withdrawnAt: announcement.withdrawnAt,

      previousAnnouncementId:
        announcement.previousAnnouncementId,

      nextAnnouncement:
        announcement.nextAnnouncement,

      createdAt: announcement.createdAt,
      updatedAt: announcement.updatedAt,
    };
  }

  private pagination(
    query: AnnouncementPaginationDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    return {
      page,
      limit,
      skip: (page - 1) * limit,
    };
  }

    async listPublic(
    accountId: string | undefined,
    query: AnnouncementPaginationDto,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        const viewer = accountId
          ? await this.audienceService.resolveViewer(
              accountId,
              db,
            )
          : null;

        const now = new Date();

        const where =
          this.audienceService.buildPublicFilter(
            viewer,
            now,
          );

        const { page, limit, skip } =
          this.pagination(query);

        const items =
          await db.announcement.findMany({
            where,

            select: publicSelect,

            orderBy: [
              { priority: 'desc' },
              { publishedAt: 'desc' },
              { id: 'desc' },
            ],

            skip,
            take: limit,
          });

        const total =
          await db.announcement.count({
            where,
          });

        return {
          items,
          total,
          page,
          limit,
          hasMore: skip + items.length < total,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .RepeatableRead,
      },
    );
  }

  async listManagement(
    accountId: string,
    query: AnnouncementManagementQueryDto,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(db, accountId);

        const now = new Date();

        const where: Prisma.AnnouncementWhereInput =
          {};

        if (query.category) {
          where.category = query.category;
        }

        switch (query.status) {
          case 'DRAFT':
            where.status = 'DRAFT';
            break;

          case 'WITHDRAWN':
            where.status = 'WITHDRAWN';
            break;

          case 'PUBLISHED':
            Object.assign(
              where,
              this.audienceService.buildActiveFilter(
                now,
              ),
            );
            break;

          case 'EXPIRED':
            where.status = 'PUBLISHED';

            where.displayUntil = {
              lte: now,
            };
            break;
        }

        const { page, limit, skip } =
          this.pagination(query);

        const items =
          await db.announcement.findMany({
            where,

            include: announcementInclude,

            orderBy: [
              { createdAt: 'desc' },
              { id: 'desc' },
            ],

            skip,
            take: limit,
          });

        const total =
          await db.announcement.count({ where });

        return {
          items: items.map((item) =>
            this.serializeManagement(item, now),
          ),

          total,
          page,
          limit,
          hasMore: skip + items.length < total,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .RepeatableRead,
      },
    );
  }

   async getManagement(
    accountId: string,
    id: string,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(
          db,
          accountId,
        );

        const announcement =
          await this.getAnnouncement(
            db,
            id,
          );

        return this.serializeManagement(
          announcement,
        );
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .RepeatableRead,
      },
    );
  }

  async createDraft(
    accountId: string,
    dto: CreateAnnouncementDto,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(
          db,
          accountId,
          true,
        );

        const audience =
          this.createAudience(dto);

        await this.audienceService.validateAudience(
          audience,
          db,
        );

        const displayUntil =
          this.parseDisplayUntil(
            dto.displayUntil,
          );

        this.validateExpiration(
          displayUntil,
          new Date(),
        );

        const announcement =
          await db.announcement.create({
            data: {
              title: dto.title,
              content: dto.content,
              category: dto.category,

              priority:
                dto.priority ?? 'NORMAL',

              linkUrl:
                this.normalizeLink(dto.linkUrl),

              displayUntil,
              targetAll: audience.targetAll,

              status: 'DRAFT',

              createdByAccountId: accountId,
            },
          });

        await this.replaceAudience(
          db,
          announcement.id,
          audience,
        );

        return this.serializeManagement(
          await this.getAnnouncement(
            db,
            announcement.id,
          ),
        );
      },
    );
  }

  async updateDraft(
    accountId: string,
    id: string,
    dto: UpdateAnnouncementDto,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(
          db,
          accountId,
          true,
        );

        const announcement =
          await this.lockAnnouncement(db, id);

        this.assertDraft(announcement);

        const audience =
          this.mergeAudience(
            announcement,
            dto,
          );

        await this.audienceService.validateAudience(
          audience,
          db,
        );

        const data:
          Prisma.AnnouncementUpdateInput = {
            targetAll: audience.targetAll,
          };

        if (dto.title !== undefined) {
          data.title = dto.title;
        }

        if (dto.content !== undefined) {
          data.content = dto.content;
        }

        if (dto.category !== undefined) {
          data.category = dto.category;
        }

        if (dto.priority !== undefined) {
          data.priority = dto.priority;
        }

        if (dto.linkUrl !== undefined) {
          data.linkUrl =
            this.normalizeLink(dto.linkUrl);
        }

        if (dto.displayUntil !== undefined) {
          const displayUntil =
            this.parseDisplayUntil(
              dto.displayUntil,
            );

          this.validateExpiration(
            displayUntil,
            new Date(),
          );

          data.displayUntil = displayUntil;
        }

        await db.announcement.update({
          where: { id },
          data,
        });

        await this.replaceAudience(
          db,
          id,
          audience,
        );

        return this.serializeManagement(
          await this.getAnnouncement(db, id),
        );
      },
    );
  }

  async deleteDraft(
    accountId: string,
    id: string,
  ): Promise<void> {
    await this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(
          db,
          accountId,
          true,
        );

        const announcement =
          await this.lockAnnouncement(db, id);

        this.assertDraft(announcement);

        await db.announcement.delete({
          where: { id },
        });
      },
    );
  }

  async publish(
    accountId: string,
    id: string,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(
          db,
          accountId,
          true,
        );

        const announcement =
          await this.lockAnnouncement(db, id);

        this.assertDraft(announcement);

        await this.audienceService.validateAudience(
          this.readAudience(announcement),
          db,
        );

        if (announcement.previousAnnouncementId) {
          const previous =
            await this.getAnnouncement(
              db,
              announcement.previousAnnouncementId,
            );

          if (previous.status !== 'WITHDRAWN') {
            throw new ConflictException(
              'The previous announcement must be withdrawn',
            );
          }
        }

        const now = new Date();

        this.validateExpiration(
          announcement.displayUntil,
          now,
        );

        this.normalizeLink(
          announcement.linkUrl,
        );

        await db.announcement.update({
          where: { id },

          data: {
            status: 'PUBLISHED',
            publishedAt: now,
            publishedByAccountId: accountId,
          },
        });

        return this.serializeManagement(
          await this.getAnnouncement(db, id),
          now,
        );
      },
    );
  }

  async withdraw(
    accountId: string,
    id: string,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(
          db,
          accountId,
          true,
        );

        const announcement =
          await this.lockAnnouncement(db, id);

        if (announcement.status !== 'PUBLISHED') {
          throw new ConflictException(
            'Only published announcements can be withdrawn',
          );
        }

        const now = new Date();

        await db.announcement.update({
          where: { id },

          data: {
            status: 'WITHDRAWN',
            withdrawnAt: now,
            withdrawnByAccountId: accountId,
          },
        });

        return this.serializeManagement(
          await this.getAnnouncement(db, id),
          now,
        );
      },
    );
  }

  async createRepublication(
    accountId: string,
    id: string,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        await this.assertDeanship(
          db,
          accountId,
          true,
        );

        const original =
          await this.lockAnnouncement(db, id);

        if (original.status !== 'WITHDRAWN') {
          throw new ConflictException(
            'Withdraw the announcement before creating a replacement',
          );
        }

        if (original.nextAnnouncement) {
          throw new ConflictException(
            'A replacement announcement already exists',
          );
        }

        const audience =
          this.readAudience(original);

        await this.audienceService.validateAudience(
          audience,
          db,
        );

        const replacement =
          await db.announcement.create({
            data: {
              title: original.title,
              content: original.content,
              category: original.category,
              priority: original.priority,
              linkUrl: original.linkUrl,
              targetAll: original.targetAll,

              displayUntil: null,

              status: 'DRAFT',

              createdByAccountId: accountId,

              previousAnnouncementId:
                original.id,
            },
          });

        await this.replaceAudience(
          db,
          replacement.id,
          audience,
        );

        return this.serializeManagement(
          await this.getAnnouncement(
            db,
            replacement.id,
          ),
        );
      },
    );
  }
}