import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  plainToInstance,
} from 'class-transformer';

import {
  validate,
} from 'class-validator';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  StudentCvSourcesService,
} from './student-cv-sources.service';

import {
  StudentCvContentDto,
  SaveStudentCvDto,
} from './dto/save-student-cv.dto';

import {
  createEmptyStudentCvContent,
  STUDENT_CV_LIMITS,
} from './student-cv.types';

import type {
  StudentCvContent,
  StudentCvDraftResponse,
  StudentCvSources,
} from './student-cv.types';

const FORBIDDEN_STORED_JSON_KEYS =
  new Set<string>([
    '__proto__',
    'constructor',
    'prototype',
  ]);

function containsForbiddenStoredJsonKeys(
  value: unknown,
): boolean {
  if (Array.isArray(value)) {
    return value.some(
      containsForbiddenStoredJsonKeys,
    );
  }

  if (
    value === null ||
    typeof value !== 'object'
  ) {
    return false;
  }

  for (const key of Object.keys(value)) {
    if (
      FORBIDDEN_STORED_JSON_KEYS.has(key)
    ) {
      return true;
    }

    const nestedValue =
      (value as Record<string, unknown>)[key];

    if (
      containsForbiddenStoredJsonKeys(
        nestedValue,
      )
    ) {
      return true;
    }
  }

  return false;
}

const draftSelect = {
  content: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.StudentCvDraftSelect;

type StoredDraft = Prisma.StudentCvDraftGetPayload<{
  select: typeof draftSelect;
}>;

@Injectable()
export class StudentCvService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly sources:
      StudentCvSourcesService,
  ) {}

  private versionConflict(): never {
    throw new ConflictException({
      code: 'STUDENT_CV_VERSION_CONFLICT',
      message:
        'Your CV draft has changed. Reload the latest version before saving.',
    });
  }

  private emptyDraft(): StudentCvDraftResponse {
    return {
      exists: false,
      version: 0,
      content: createEmptyStudentCvContent(),
      createdAt: null,
      updatedAt: null,
    };
  }

private async validateStoredContent(
  content: Prisma.JsonValue,
): Promise<StudentCvContent> {
  if (
    !content ||
    typeof content !== 'object' ||
    Array.isArray(content) ||
    containsForbiddenStoredJsonKeys(content)
  ) {
    throw new InternalServerErrorException(
      'The stored CV draft is invalid.',
    );
  }

  const dto = plainToInstance(
    StudentCvContentDto,
    content,
  );

  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });

  if (errors.length > 0) {
    throw new InternalServerErrorException(
      'The stored CV draft is invalid.',
    );
  }

  return dto;
}

  private async toDraftResponse(
    draft: StoredDraft,
  ): Promise<StudentCvDraftResponse> {
    const content = await this.validateStoredContent(
      draft.content,
    );

    return {
      exists: true,
      version: draft.version,
      content,
      createdAt: draft.createdAt.toISOString(),
      updatedAt: draft.updatedAt.toISOString(),
    };
  }

  private validateVerifiedSelections(
    content: StudentCvContent,
    sources: StudentCvSources,
  ): void {
    const sections = [
      'memberships',
      'boardAppointments',
      'eventAttendances',
      'certificates',
    ] as const;

    const unavailableSelections: {
      section: typeof sections[number];
      sourceId: string;
    }[] = [];

    for (const section of sections) {
      const availableIds = new Set(
        sources[section].map(
          source => source.sourceId,
        ),
      );

      for (
        const selection of
        content.verifiedSelections[section]
      ) {
        if (!availableIds.has(selection.sourceId)) {
          unavailableSelections.push({
            section,
            sourceId: selection.sourceId,
          });
        }
      }
    }

    if (unavailableSelections.length > 0) {
      throw new BadRequestException({
        code: 'STUDENT_CV_SOURCE_UNAVAILABLE',
        message:
          'One or more selected verified experiences are unavailable.',
        unavailableSelections,
      });
    }
  }

  async getSources(
    accountId: string,
  ): Promise<StudentCvSources> {
    return this.sources.getSources(accountId);
  }

  async getDraft(
    accountId: string,
  ): Promise<StudentCvDraftResponse> {
    const studentId =
      await this.sources.getStudentId(accountId);

    const draft =
      await this.prisma.studentCvDraft.findUnique({
        where: {
          studentId,
        },

        select: draftSelect,
      });

    if (!draft) {
      return this.emptyDraft();
    }

    return this.toDraftResponse(draft);
  }

  async saveDraft(
    accountId: string,
    dto: SaveStudentCvDto,
  ): Promise<StudentCvDraftResponse> {
    const studentId =
      await this.sources.getStudentId(accountId);

    const existing =
      await this.prisma.studentCvDraft.findUnique({
        where: {
          studentId,
        },

        select: {
          version: true,
        },
      });

    const currentVersion =
      existing?.version ?? 0;

    if (dto.version !== currentVersion) {
      this.versionConflict();
    }

    if (
      currentVersion >=
      STUDENT_CV_LIMITS.maxDraftVersion
    ) {
      throw new ConflictException({
        code: 'STUDENT_CV_VERSION_LIMIT',
        message:
          'The CV draft version limit has been reached.',
      });
    }

    const sources =
      await this.sources.getSources(accountId);

    this.validateVerifiedSelections(
      dto.content,
      sources,
    );

    const content = JSON.parse(
      JSON.stringify(dto.content),
    ) as Prisma.InputJsonObject;

    if (dto.version === 0) {
      try {
        const created =
          await this.prisma.studentCvDraft.create({
            data: {
              studentId,
              content,
              version: 1,
            },

            select: draftSelect,
          });

        return this.toDraftResponse(created);
      } catch (error) {
        if (
          error instanceof
            Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          this.versionConflict();
        }

        throw error;
      }
    }

    const updated =
      await this.prisma.$transaction(
        async tx => {
          const result =
            await tx.studentCvDraft.updateMany({
              where: {
                studentId,
                version: dto.version,
              },

              data: {
                content,

                version: {
                  increment: 1,
                },
              },
            });

          if (result.count !== 1) {
            this.versionConflict();
          }

          return tx.studentCvDraft.findUniqueOrThrow({
            where: {
              studentId,
            },

            select: draftSelect,
          });
        },
      );

    return this.toDraftResponse(updated);
  }
}