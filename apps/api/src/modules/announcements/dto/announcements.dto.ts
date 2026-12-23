import { Transform, Type } from 'class-transformer';

import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

import {
  AccountRole,
  AnnouncementCategory,
  AnnouncementPriority,
  AnnouncementStatus,
} from '../../../generated/prisma/client';

function trimString(value: unknown): unknown {
  return typeof value === 'string'
    ? value.trim()
    : value;
}

function trimAnnouncementLink(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  // Preserve invalid input so validation can reject it.
  if (/[\u0000-\u001F\u007F-\u009F]/u.test(value)) {
    return value;
  }

  return value.trim();
}

export class CreateAnnouncementDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @Matches(/^[^\u0000]*$/u)
  title!: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  @Matches(/^[^\u0000]*$/u)
  content!: string;

  @IsEnum(AnnouncementCategory)
  category!: AnnouncementCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(AnnouncementPriority)
  priority?: AnnouncementPriority;

   @ValidateIf(
    (_object, value) =>
      value !== undefined && value !== null,
  )
  @Transform(({ value }) => trimAnnouncementLink(value))
  @IsString()
  @MaxLength(2048)
  @Matches(/^[^\u0000-\u001F\u007F-\u009F]*$/u, {
    message: 'Announcement links must not contain control characters',
  })
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_valid_protocol: true,
    disallow_auth: true,
  })
  linkUrl?: string | null;

  @ValidateIf(
    (_object, value) =>
      value !== undefined && value !== null,
  )
  @IsString()
  @IsISO8601({
    strict: true,
    strictSeparator: true,
  })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  displayUntil?: string | null;

  @IsBoolean()
  targetAll!: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(4)
  @IsEnum(AccountRole, { each: true })
  roles?: AccountRole[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  facultyIds?: string[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  majorIds?: string[];
}

export class UpdateAnnouncementDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @Matches(/^[^\u0000]*$/u)
  title?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  @Matches(/^[^\u0000]*$/u)
  content?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(AnnouncementCategory)
  category?: AnnouncementCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(AnnouncementPriority)
  priority?: AnnouncementPriority;

    @ValidateIf(
    (_object, value) =>
      value !== undefined && value !== null,
  )
  @Transform(({ value }) => trimAnnouncementLink(value))
  @IsString()
  @MaxLength(2048)
  @Matches(/^[^\u0000-\u001F\u007F-\u009F]*$/u, {
    message: 'Announcement links must not contain control characters',
  })
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_valid_protocol: true,
    disallow_auth: true,
  })
  linkUrl?: string | null;

  @ValidateIf(
    (_object, value) =>
      value !== undefined && value !== null,
  )
  @IsString()
  @IsISO8601({
    strict: true,
    strictSeparator: true,
  })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  displayUntil?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  targetAll?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(4)
  @IsEnum(AccountRole, { each: true })
  roles?: AccountRole[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  facultyIds?: string[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  majorIds?: string[];
}

export class AnnouncementPaginationDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export enum AnnouncementManagementFilter {
  ALL = 'ALL',
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  WITHDRAWN = 'WITHDRAWN',
  EXPIRED = 'EXPIRED',
}

export class AnnouncementManagementQueryDto
  extends AnnouncementPaginationDto
{
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(AnnouncementManagementFilter)
  status?: AnnouncementManagementFilter;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(AnnouncementCategory)
  category?: AnnouncementCategory;
}