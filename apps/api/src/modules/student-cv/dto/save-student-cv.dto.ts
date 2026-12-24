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
  StudentCvVerifiedSelection,
  StudentCvVerifiedSelections,
  StudentCvManualExperience,
  StudentCvManualEducation,
  StudentCvManualCertification,
  StudentCvManualSections,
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

function sourceId(value: unknown): unknown {
  if (
    value &&
    typeof value === 'object' &&
    'sourceId' in value
  ) {
    return value.sourceId;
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

// Verified selections

export class StudentCvVerifiedSelectionDto
  implements StudentCvVerifiedSelection
{
  @IsDefined()
  @Transform(({ value }) => normalizeUuid(value))
  @IsUUID()
  sourceId: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.description)
  @Matches(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/u)
  description?: string;
}

export class StudentCvVerifiedSelectionsDto
  implements StudentCvVerifiedSelections
{
  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.verifiedSelectionsPerSection)
  @ArrayUnique(sourceId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvVerifiedSelectionDto)
  memberships: StudentCvVerifiedSelectionDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.verifiedSelectionsPerSection)
  @ArrayUnique(sourceId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvVerifiedSelectionDto)
  boardAppointments: StudentCvVerifiedSelectionDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.verifiedSelectionsPerSection)
  @ArrayUnique(sourceId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvVerifiedSelectionDto)
  eventAttendances: StudentCvVerifiedSelectionDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.verifiedSelectionsPerSection)
  @ArrayUnique(sourceId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvVerifiedSelectionDto)
  certificates: StudentCvVerifiedSelectionDto[];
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

// Manual experiences

export class StudentCvManualExperienceDto
  extends StudentCvDatedManualEntryDto
  implements StudentCvManualExperience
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
  @MinLength(1)
  @MaxLength(LIMITS.organization)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  organization?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.location)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  location?: string;
}

// Manual education

export class StudentCvManualEducationDto
  extends StudentCvDatedManualEntryDto
  implements StudentCvManualEducation
{
  @IsDefined()
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.organization)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  institution: string;

  @IsDefined()
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.title)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  qualification: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MinLength(1)
  @MaxLength(LIMITS.title)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  fieldOfStudy?: string;
}

// Manual certifications

export class StudentCvManualCertificationDto
  extends StudentCvManualEntryDto
  implements StudentCvManualCertification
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
  @MinLength(1)
  @MaxLength(LIMITS.organization)
  @Matches(/^[^\u0000-\u001F\u007F]+$/u)
  issuer?: string;

  @ValidateIf((_object, value) => value !== undefined)
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @Validate(StudentCvCalendarDateConstraint)
  issuedDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => trimText(value))
 @IsString()
  @Validate(StudentCvDocumentTextConstraint)
  @MaxLength(LIMITS.url)
  @Validate(StudentCvWebUrlConstraint)
  credentialUrl?: string;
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

// Manual sections

export class StudentCvManualSectionsDto
  implements StudentCvManualSections
{
  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvManualEducationDto)
  education: StudentCvManualEducationDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvManualExperienceDto)
  workExperience: StudentCvManualExperienceDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvManualExperienceDto)
  projects: StudentCvManualExperienceDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvManualExperienceDto)
  leadership: StudentCvManualExperienceDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvManualExperienceDto)
  extracurricular: StudentCvManualExperienceDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvManualExperienceDto)
  activities: StudentCvManualExperienceDto[];

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LIMITS.manualEntriesPerSection)
  @ArrayUnique(entryId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StudentCvManualCertificationDto)
  certifications: StudentCvManualCertificationDto[];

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

// Complete editable CV content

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
  @Type(() => StudentCvVerifiedSelectionsDto)
  verifiedSelections: StudentCvVerifiedSelectionsDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => StudentCvManualSectionsDto)
  manualSections: StudentCvManualSectionsDto;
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