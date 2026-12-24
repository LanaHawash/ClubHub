import { Transform, Type } from 'class-transformer';

import {
  ArrayMaxSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEmail,
   IsInt,
  IsIn,
  IsNumber,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

import {
  STUDENT_CV_LIMITS,
  STUDENT_CV_SCHEMA_VERSION,
} from '../student-cv.types';

import type {
  StudentCvContent,
  StudentCvPersonalDetails,
  StudentCvEducationDetails,
  StudentCvAcademicProject,
  StudentCvLanguage,
  StudentCvSaveRequest,
} from '../student-cv.types';

const LIMITS = STUDENT_CV_LIMITS;

function isValidDocumentText(
  value: unknown,
): value is string {
  if (typeof value !== 'string') {
    return false;
  }

  for (const character of value) {
    const codePoint = character.codePointAt(0)!;

    const validXmlCharacter =
      codePoint === 0x09 ||
      codePoint === 0x0a ||
      codePoint === 0x0d ||
      (
        codePoint >= 0x20 &&
        codePoint <= 0xd7ff
      ) ||
      (
        codePoint >= 0xe000 &&
        codePoint <= 0xfffd
      ) ||
      (
        codePoint >= 0x10000 &&
        codePoint <= 0x10ffff
      );

    if (!validXmlCharacter) {
      return false;
    }

    const isNonCharacter =
      (
        codePoint >= 0xfdd0 &&
        codePoint <= 0xfdef
      ) ||
      (codePoint & 0xffff) === 0xfffe ||
      (codePoint & 0xffff) === 0xffff;

    if (isNonCharacter) {
      return false;
    }
  }

  return true;
}

// Shared validation helpers

function trimText(value: unknown): unknown {
  return typeof value === 'string'
    ? value.trim()
    : value;
}

function normalizeUuid(value: unknown): unknown {
  return typeof value === 'string'
    ? value.trim().toLowerCase()
    : value;
}

function isCalendarDate(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith('0000-')
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function isSafeWebUrl(
  value: unknown,
  httpsOnly = false,
): boolean {
  if (
    typeof value !== 'string' ||
    !isValidDocumentText(value) ||
    value.length === 0 ||
    value.length > LIMITS.url ||
    /[\s\u0000-\u001F\u007F\\]/u.test(value) ||
    !/^https?:\/\/[^/]/i.test(value) ||
    /%(?![0-9a-fA-F]{2})/.test(value)
  ) {
    return false;
  }

  try {
    const url = new URL(value);

    const validProtocol = httpsOnly
      ? url.protocol === 'https:'
      : url.protocol === 'https:' ||
        url.protocol === 'http:';

    return (
      validProtocol &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function entryId(value: unknown): unknown {
  if (value && typeof value === 'object' && 'id' in value) {
    return value.id;
  }

  return value;
}

function normalizedText(value: unknown): unknown {
  return typeof value === 'string'
    ? value.trim().toLowerCase()
    : value;
}

function languageName(value: unknown): unknown {
  if (
    value &&
    typeof value === 'object' &&
    'name' in value
  ) {
    return normalizedText(value.name);
  }

  return value;
}

// Custom validators

@ValidatorConstraint({
  name: 'studentCvDocumentText',
  async: false,
})
export class StudentCvDocumentTextConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    return isValidDocumentText(value);
  }

  defaultMessage(): string {
    return 'Text contains invalid Unicode or unsupported document characters.';
  }
}

@ValidatorConstraint({
  name: 'studentCvCalendarDate',
  async: false,
})
export class StudentCvCalendarDateConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    return isCalendarDate(value);
  }

  defaultMessage(): string {
    return 'Date must be a valid calendar date in YYYY-MM-DD format.';
  }
}

@ValidatorConstraint({
  name: 'studentCvDateRange',
  async: false,
})
export class StudentCvDateRangeConstraint
  implements ValidatorConstraintInterface
{
  validate(
    value: unknown,
    args: ValidationArguments,
  ): boolean {
    const entry = args.object as {
      startDate?: unknown;
      endDate?: unknown;
    };

    if (typeof value !== 'boolean') {
      return false;
    }

    if (
      entry.startDate !== undefined &&
      !isCalendarDate(entry.startDate)
    ) {
      return false;
    }

    if (
      entry.endDate !== undefined &&
      !isCalendarDate(entry.endDate)
    ) {
      return false;
    }

    if (value && entry.endDate !== undefined) {
      return false;
    }

    if (
      isCalendarDate(entry.startDate) &&
      isCalendarDate(entry.endDate) &&
      entry.endDate < entry.startDate
    ) {
      return false;
    }

    return true;
  }

  defaultMessage(): string {
    return (
      'Experience dates must be chronological, and ' +
      'ongoing experiences cannot have an end date.'
    );
  }
}

@ValidatorConstraint({
  name: 'studentCvWebUrl',
  async: false,
})
export class StudentCvWebUrlConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    return isSafeWebUrl(value);
  }

  defaultMessage(): string {
    return 'URL must be a valid HTTP or HTTPS URL without credentials.';
  }
}

@ValidatorConstraint({
  name: 'studentCvLinkedInUrl',
  async: false,
})
export class StudentCvLinkedInUrlConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    if (
      typeof value !== 'string' ||
      !isSafeWebUrl(value, true)
    ) {
      return false;
    }

    const url = new URL(value);

    const validHost =
      url.hostname === 'linkedin.com' ||
      url.hostname.endsWith('.linkedin.com');

    if (!validHost || url.port) {
      return false;
    }

    const match =
      /^\/in\/([^/]+)\/?$/.exec(url.pathname);

    if (!match) {
      return false;
    }

    try {
      const profileName =
        decodeURIComponent(match[1]);

      return (
        isValidDocumentText(profileName) &&
        /^[\p{L}\p{M}\p{N}_.-]+$/u.test(
          profileName,
        ) &&
        profileName !== '.' &&
        profileName !== '..'
      );
    } catch {
      return false;
    }
  }

  defaultMessage(): string {
    return 'LinkedIn URL must be a valid HTTPS personal profile URL.';
  }
}
const GITHUB_RESERVED_PROFILE_ROUTES =
  new Set<string>([
    'about',
    'account',
    'apps',
    'blog',
    'business',
    'collections',
    'contact',
    'customer-stories',
    'dashboard',
    'enterprise',
    'events',
    'explore',
    'features',
    'gist',
    'issues',
    'join',
    'login',
    'logout',
    'marketplace',
    'new',
    'notifications',
    'organizations',
    'orgs',
    'pricing',
    'pulls',
    'search',
    'security',
    'sessions',
    'settings',
    'signup',
    'site',
    'sponsors',
    'topics',
    'trending',
    'users',
  ]);
@ValidatorConstraint({
  name: 'studentCvGithubUrl',
  async: false,
})
export class StudentCvGithubUrlConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    if (
      typeof value !== 'string' ||
      !isSafeWebUrl(value, true)
    ) {
      return false;
    }

    const url = new URL(value);

    const validHost =
      url.hostname === 'github.com' ||
      url.hostname === 'www.github.com';

    if (!validHost || url.port) {
      return false;
    }

    const match =
      /^\/([a-zA-Z0-9-]+)\/?$/.exec(
        url.pathname,
      );

    if (!match) {
      return false;
    }

    const username = match[1];

    if (
      username.length > 39 ||
      username.startsWith('-') ||
      username.endsWith('-') ||
      username.includes('--')
    ) {
      return false;
    }

    return !GITHUB_RESERVED_PROFILE_ROUTES.has(
      username.toLowerCase(),
    );
  }

  defaultMessage(): string {
    return 'GitHub URL must be a valid HTTPS profile URL.';
  }
}
@ValidatorConstraint({
  name: 'studentCvGpaRange',
  async: false,
})
export class StudentCvGpaRangeConstraint
  implements ValidatorConstraintInterface
{
  validate(
    _value: unknown,
    args: ValidationArguments,
  ): boolean {
    const education = args.object as {
      gpa?: unknown;
      gpaScale?: unknown;
    };

    const { gpa, gpaScale } = education;

    if (
      gpa === undefined &&
      gpaScale === undefined
    ) {
      return true;
    }

    return (
      typeof gpa === 'number' &&
      typeof gpaScale === 'number' &&
      Number.isFinite(gpa) &&
      Number.isFinite(gpaScale) &&
      gpaScale > 0 &&
      gpa >= 0 &&
      gpa <= gpaScale
    );
  }

  defaultMessage(): string {
    return (
      'GPA and GPA scale must be provided together, ' +
      'with a positive scale and a GPA between zero ' +
      'and the scale.'
    );
  }
}

// Personal details

export class StudentCvPersonalDetailsDto
  implements StudentCvPersonalDetails
{
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @IsEmail()
  @MaxLength(LIMITS.contactEmail)
  contactEmail?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.phone)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  phone?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MaxLength(LIMITS.url)
  @Validate(StudentCvLinkedInUrlConstraint)
  linkedInUrl?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MaxLength(LIMITS.url)
  @Validate(StudentCvWebUrlConstraint)
  portfolioUrl?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MaxLength(LIMITS.url)
  @Validate(StudentCvGithubUrlConstraint)
  githubUrl?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.summary)
  @Matches(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/u)
  summary?: string;
}

// Reusable education details

export class StudentCvEducationDetailsDto
  implements StudentCvEducationDetails
{
  @ValidateIf(
    (object, value) =>
      value !== undefined ||
      object.gpaScale !== undefined,
  )
  @IsNumber({
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0)
  @Validate(StudentCvGpaRangeConstraint)
  gpa?: number;

  @ValidateIf(
    (object, value) =>
      value !== undefined ||
      object.gpa !== undefined,
  )
  @IsNumber({
    allowNaN: false,
    allowInfinity: false,
  })
  @Validate(StudentCvGpaRangeConstraint)
  gpaScale?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @Validate(StudentCvCalendarDateConstraint)
  graduationDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsIn(['EXPECTED', 'GRADUATED'])
  graduationStatus?: 'EXPECTED' | 'GRADUATED';
}
// Shared manual-entry fields

export class StudentCvManualEntryDto {
  @IsDefined()
  @Transform(({ value }) => normalizeUuid(value))
  @IsUUID()
  id: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.description)
  @Matches(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/u)
  description?: string;
}

export class StudentCvDatedManualEntryDto
  extends StudentCvManualEntryDto
{
  @ValidateIf((_object, value) => value !== undefined)
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @Validate(StudentCvCalendarDateConstraint)
  startDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @Validate(StudentCvCalendarDateConstraint)
  endDate?: string;

  @IsDefined()
  @IsBoolean()
  @Validate(StudentCvDateRangeConstraint)
  ongoing: boolean;
}

// Reusable academic projects

export class StudentCvAcademicProjectDto
  extends StudentCvDatedManualEntryDto
  implements StudentCvAcademicProject
{
  @IsDefined()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.title)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  title: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MaxLength(LIMITS.url)
  @Validate(StudentCvWebUrlConstraint)
  projectUrl?: string;
}

// Languages

export class StudentCvLanguageDto
  implements StudentCvLanguage
{
  @IsDefined()
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.language)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  name: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.proficiency)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  proficiency?: string;
}

// Complete reusable student information

export class StudentCvContentDto
  implements StudentCvContent
{
  @IsDefined()
  @IsInt()
  @Equals(STUDENT_CV_SCHEMA_VERSION)
  schemaVersion: typeof STUDENT_CV_SCHEMA_VERSION;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => StudentCvPersonalDetailsDto)
  personalDetails: StudentCvPersonalDetailsDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => StudentCvEducationDetailsDto)
  education: StudentCvEducationDetailsDto;

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvAcademicProjectDto)
  projects: StudentCvAcademicProjectDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.skills)
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map(trimText)
      : value,
  )
  @IsString({ each: true })
  @Validate(
    StudentCvDocumentTextConstraint,
    { each: true },
  )
  @MinLength(1, { each: true })
  @MaxLength(LIMITS.skill, { each: true })
  @Matches(
    /^[^\u0000-\u001F\u007F]+$/u,
    { each: true },
  )
  @ArrayUnique(normalizedText)
  skills: string[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.languages)
  @ArrayUnique(languageName)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvLanguageDto)
  languages: StudentCvLanguageDto[];
}

// Save request

export class SaveStudentCvDto
  implements StudentCvSaveRequest
{
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(LIMITS.maxDraftVersion)
  version: number;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => StudentCvContentDto)
  content: StudentCvContentDto;
}

// Shared preview and export request

export class StudentCvDocumentRequestDto {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => StudentCvContentDto)
  content: StudentCvContentDto;
}