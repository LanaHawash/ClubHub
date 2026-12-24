import {
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';

import {
  SaveStudentCvDto,
  StudentCvDocumentRequestDto,
} from './save-student-cv.dto';

import {
  createEmptyStudentCvContent,
  STUDENT_CV_LIMITS,
} from '../student-cv.types';

const UUID = '550e8400-e29b-41d4-a716-446655440000';

function createRequest() {
  return {
    version: 0,
    content: createEmptyStudentCvContent(),
  };
}

function createExperience() {
  return {
    id: UUID,
    title: 'University Software Project',
    startDate: '2025-01-01',
    endDate: '2026-01-01',
    ongoing: false,
  };
}

async function validateSave(payload: unknown) {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  return pipe.transform(payload, {
    type: 'body',
    metatype: SaveStudentCvDto,
  });
}

async function validateDocument(payload: unknown) {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  return pipe.transform(payload, {
    type: 'body',
    metatype: StudentCvDocumentRequestDto,
  });
}

describe('Student CV DTO validation', () => {
  describe('Valid requests', () => {
    it('accepts an empty CV draft', async () => {
      await expect(
        validateSave(createRequest()),
      ).resolves.toBeDefined();
    });

    it('accepts valid personal details', async () => {
      const request = createRequest();

      request.content.personalDetails = {
        contactEmail: 'student@example.com',
        phone: '+970 599 123456',
        linkedInUrl: 'https://www.linkedin.com/in/student',
        githubUrl: 'https://github.com/student',
        portfolioUrl: 'https://example.com',
        summary: 'Computer engineering student.',
      };

      await expect(
        validateSave(request),
      ).resolves.toBeDefined();
    });

   it('accepts valid reusable education details', async () => {
  const request = createRequest();

  request.content.education = {
    gpa: 85,
    gpaScale: 100,
    graduationDate: '2027-06-30',
    graduationStatus: 'EXPECTED',
  };

  await expect(
    validateSave(request),
  ).resolves.toBeDefined();
});

    it('accepts valid manual experience', async () => {
      const request = createRequest();

      request.content.projects = [
        createExperience(),
      ];

      await expect(
        validateSave(request),
      ).resolves.toBeDefined();
    });

    it('accepts multilingual content', async () => {
      const request = createRequest();

      request.content.personalDetails.summary =
        'طالبة هندسة الحاسوب\nComputer engineering student';

      request.content.skills = [
        'Java',
        'البرمجة',
      ];

      await expect(
        validateSave(request),
      ).resolves.toBeDefined();
    });

    it('creates independent empty drafts', () => {
      const first = createEmptyStudentCvContent();
      const second = createEmptyStudentCvContent();

      first.skills.push('Java');

      expect(second.skills).toEqual([]);
    });
  });

  describe('Draft version', () => {
    it.each([
      0,
      1,
      100,
      2147483647,
    ])('accepts version %p', async (version) => {
      await expect(
        validateSave({
          ...createRequest(),
          version,
        }),
      ).resolves.toBeDefined();
    });

    it.each([
      -1,
      1.5,
      2147483648,
      '1',
      '',
      null,
      true,
      false,
      [],
      {},
      NaN,
      Infinity,
    ])('rejects version %p', async (version) => {
      await expect(
        validateSave({
          ...createRequest(),
          version,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a missing version', async () => {
      await expect(
        validateSave({
          content: createEmptyStudentCvContent(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('Schema version', () => {
    it.each([
  0,
  1,
  3,
  -1,
  1.5,
  '2',
  null,
])('rejects schema version %p', async (schemaVersion) => {
      const request = createRequest();

      await expect(
        validateSave({
          ...request,
          content: {
            ...request.content,
            schemaVersion,
          },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('Required structures', () => {
    it.each([
      null,
      '',
      123,
      true,
      [],
      {},
    ])('rejects malformed content %p', async (content) => {
      await expect(
        validateSave({
          version: 0,
          content,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([
  'personalDetails',
  'education',
  'projects',
  'skills',
  'languages',
  'schemaVersion',
])('rejects missing content field %s', async (field) => {
      const request = createRequest();

      const content: Record<string, unknown> = {
        ...request.content,
      };

      delete content[field];

      await expect(
        validateSave({
          version: 0,
          content,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([
  null,
  123,
  true,
  'invalid',
  [],
])('rejects malformed project entry %p', async (entry) => {
  const request = createRequest();

  await expect(
    validateSave({
      ...request,
      content: {
        ...request.content,
        projects: [entry],
      },
    }),
  ).rejects.toBeInstanceOf(BadRequestException);
});
  });

  describe('Unauthorized properties', () => {
    it.each([
      'studentId',
      'accountId',
      'role',
      'status',
    ])('rejects unexpected request property %s', async (field) => {
      await expect(
        validateSave({
          ...createRequest(),
          [field]: 'unauthorized',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

   it.each([
  'verifiedSelections',
  'manualSections',
  'memberships',
  'boardAppointments',
  'eventAttendances',
  'certificates',
  'generatedCv',
  'excludedSources',
  'template',
])('rejects non-reusable content property %s', async (field) => {
  const request = createRequest();

  await expect(
    validateSave({
      ...request,
      content: {
        ...request.content,
        [field]: [],
      },
    }),
  ).rejects.toBeInstanceOf(BadRequestException);
});

    it('rejects an editable official full name', async () => {
      const request = createRequest();

      await expect(
        validateSave({
          ...request,
          content: {
            ...request.content,
            personalDetails: {
              fullName: 'Another Student',
            },
          },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

 describe('UUID validation', () => {
  it.each([
    '',
    'invalid-uuid',
    '123',
    null,
    123,
    {},
    [],
  ])('rejects invalid project ID %p', async (id) => {
    const request = createRequest();

    await expect(
      validateSave({
        ...request,
        content: {
          ...request.content,
          projects: [
            {
              ...createExperience(),
              id,
            },
          ],
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('normalizes uppercase project UUIDs', async () => {
    const request = createRequest();

    request.content.projects = [
      {
        ...createExperience(),
        id: ` ${UUID.toUpperCase()} `,
      },
    ];

    const result = await validateSave(request);

    expect(result.content.projects[0].id).toBe(UUID);
  });
});

  describe('Duplicate prevention', () => {
    it('rejects normalized duplicate project IDs', async () => {
  const request = createRequest();

  request.content.projects = [
    createExperience(),
    {
      ...createExperience(),
      id: UUID.toUpperCase(),
    },
  ];

  await expect(
    validateSave(request),
  ).rejects.toBeInstanceOf(BadRequestException);
});

    it('rejects duplicate manual entries', async () => {
      const request = createRequest();

      request.content.projects = [
        createExperience(),
        createExperience(),
      ];

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects normalized duplicate skills', async () => {
      const request = createRequest();

      request.content.skills = [
        'Java',
        ' java ',
      ];

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects normalized duplicate languages', async () => {
      const request = createRequest();

      request.content.languages = [
        { name: 'English' },
        { name: ' english ' },
      ];

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('GPA validation', () => {
  it.each([
    [0, 4],
    [3.5, 4],
    [4, 4],
    [85, 100],
    [100, 100],
    [8.5, 10],
  ])('accepts GPA %p on scale %p', async (gpa, gpaScale) => {
    const request = createRequest();

    request.content.education = {
      gpa,
      gpaScale,
    };

    await expect(
      validateSave(request),
    ).resolves.toBeDefined();
  });

  it.each([
    { gpa: -1, gpaScale: 4 },
    { gpa: 5, gpaScale: 4 },
    { gpa: 0, gpaScale: 0 },
    { gpa: 3, gpaScale: -4 },
    { gpa: 3 },
    { gpaScale: 4 },
    { gpa: '3.5', gpaScale: 4 },
    { gpa: 3.5, gpaScale: '4' },
    { gpa: null, gpaScale: 4 },
    { gpa: 3.5, gpaScale: null },
    { gpa: NaN, gpaScale: 4 },
    { gpa: 3.5, gpaScale: Infinity },
    { gpa: true, gpaScale: 4 },
  ])('rejects invalid education GPA %p', async (education) => {
    const request = createRequest();

    await expect(
      validateSave({
        ...request,
        content: {
          ...request.content,
          education,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Graduation information', () => {
  it.each([
    'EXPECTED',
    'GRADUATED',
  ] as const)('accepts graduation status %s', async (graduationStatus) => {
    const request = createRequest();

    request.content.education = {
      graduationStatus,
      graduationDate: '2027-06-30',
    };

    await expect(
      validateSave(request),
    ).resolves.toBeDefined();
  });

  it.each([
    { graduationStatus: 'INVALID' },
    { graduationStatus: null },
    { graduationStatus: 123 },
    { graduationDate: '2027-02-29' },
    { graduationDate: '2027-13-01' },
    { graduationDate: 'invalid' },
    { graduationDate: null },
    { majorName: 'Forged major' },
    { facultyName: 'Forged faculty' },
    { universityName: 'Forged university' },
  ])('rejects invalid graduation information %p', async (education) => {
    const request = createRequest();

    await expect(
      validateSave({
        ...request,
        content: {
          ...request.content,
          education,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

  describe('Calendar dates', () => {
    it.each([
      '2026-02-29',
      '2026-02-30',
      '2026-04-31',
      '2026-13-01',
      '2026-00-01',
      '2026-01-00',
      '0000-01-01',
      '2026-1-1',
      '2026-01-01T00:00:00Z',
      'invalid',
      '',
    ])('rejects invalid date %s', async (startDate) => {
      const request = createRequest();

      request.content.projects = [
        {
          ...createExperience(),
          startDate,
        },
      ];

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts a valid leap day', async () => {
      const request = createRequest();

      request.content.projects = [
        {
          ...createExperience(),
          startDate: '2024-02-29',
        },
      ];

      await expect(
        validateSave(request),
      ).resolves.toBeDefined();
    });

    it('rejects reversed dates', async () => {
      const request = createRequest();

      request.content.projects = [
        {
          ...createExperience(),
          startDate: '2026-01-01',
          endDate: '2025-01-01',
        },
      ];

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an ongoing experience with an end date', async () => {
      const request = createRequest();

      request.content.projects = [
        {
          ...createExperience(),
          ongoing: true,
        },
      ];

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts an ongoing experience without an end date', async () => {
      const request = createRequest();

      request.content.projects = [
        {
          id: UUID,
          title: 'Developer',
          startDate: '2025-01-01',
          ongoing: true,
        },
      ];

      await expect(
        validateSave(request),
      ).resolves.toBeDefined();
    });
  });

  describe('URL validation', () => {
    it.each([
      'javascript:alert(1)',
      'ftp://example.com',
      '//example.com',
      '/relative/path',
      'https://user:password@example.com',
      'https://exa mple.com',
      'https://',
      'https://example.com/\npath',
    ])('rejects unsafe portfolio URL %s', async (portfolioUrl) => {
      const request = createRequest();

      request.content.personalDetails.portfolioUrl =
        portfolioUrl;

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([
      'http://linkedin.com/in/student',
      'https://linkedin.com.example.com/in/student',
      'https://example.com/in/student',
      'https://linkedin.com/company/example',
    ])('rejects invalid LinkedIn URL %s', async (linkedInUrl) => {
      const request = createRequest();

      request.content.personalDetails.linkedInUrl =
        linkedInUrl;

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([
      'http://github.com/student',
      'https://github.com.example.com/student',
      'https://github.com/student/repository',
      'https://example.com/student',
    ])('rejects invalid GitHub URL %s', async (githubUrl) => {
      const request = createRequest();

      request.content.personalDetails.githubUrl =
        githubUrl;

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
  describe('Academic project links', () => {
  it.each([
    'https://github.com/student/project',
    'https://example.com/project-demo',
    'http://example.com/project',
  ])('accepts safe project URL %s', async (projectUrl) => {
    const request = createRequest();

    request.content.projects = [
      {
        ...createExperience(),
        projectUrl,
      },
    ];

    await expect(
      validateSave(request),
    ).resolves.toBeDefined();
  });

  it.each([
    'javascript:alert(1)',
    'ftp://example.com',
    '/relative/project',
    'https://user:password@example.com',
    'https://',
    '',
    null,
    123,
  ])('rejects unsafe project URL %p', async (projectUrl) => {
    const request = createRequest();

    await expect(
      validateSave({
        ...request,
        content: {
          ...request.content,
          projects: [
            {
              ...createExperience(),
              projectUrl,
            },
          ],
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

  describe('Optional fields and text limits', () => {
    it.each([
      null,
      '',
      '   ',
      123,
      true,
      {},
      [],
      'invalid\u0000text',
    ])('rejects invalid summary %p', async (summary) => {
      const request = createRequest();

      await expect(
        validateSave({
          ...request,
          content: {
            ...request.content,
            personalDetails: { summary },
          },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts the maximum summary length', async () => {
      const request = createRequest();

      request.content.personalDetails.summary =
        'a'.repeat(STUDENT_CV_LIMITS.summary);

      await expect(
        validateSave(request),
      ).resolves.toBeDefined();
    });

    it('rejects an oversized summary', async () => {
      const request = createRequest();

      request.content.personalDetails.summary =
        'a'.repeat(STUDENT_CV_LIMITS.summary + 1);

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('trims valid text', async () => {
      const request = createRequest();

      request.content.personalDetails.summary =
        '  Computer engineering student  ';

      const result = await validateSave(request);

      expect(result.content.personalDetails.summary).toBe(
        'Computer engineering student',
      );
    });

    it('rejects an invalid email', async () => {
      const request = createRequest();

      request.content.personalDetails.contactEmail =
        'invalid-email';

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('Array limits', () => {
    it('accepts the maximum number of skills', async () => {
      const request = createRequest();

      request.content.skills =
        Array.from(
          { length: STUDENT_CV_LIMITS.skills },
          (_, index) => `Skill ${index}`,
        );

      await expect(
        validateSave(request),
      ).resolves.toBeDefined();
    });

    it('rejects too many skills', async () => {
      const request = createRequest();

      request.content.skills =
        Array.from(
          { length: STUDENT_CV_LIMITS.skills + 1 },
          (_, index) => `Skill ${index}`,
        );

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects too many languages', async () => {
      const request = createRequest();

      request.content.languages =
        Array.from(
          { length: STUDENT_CV_LIMITS.languages + 1 },
          (_, index) => ({
            name: `Language ${index}`,
          }),
        );

      await expect(
        validateSave(request),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('Preview and export validation', () => {
    it('accepts valid document content', async () => {
      await expect(
        validateDocument({
          content: createEmptyStudentCvContent(),
        }),
      ).resolves.toBeDefined();
    });

    it('rejects missing document content', async () => {
      await expect(
        validateDocument({}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects null document content', async () => {
      await expect(
        validateDocument({
          content: null,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects unexpected draft version', async () => {
      await expect(
        validateDocument({
          content: createEmptyStudentCvContent(),
          version: 1,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects invalid nested document content', async () => {
      const content = createEmptyStudentCvContent();

      content.skills = [
        'Java',
        'java',
      ];

      await expect(
        validateDocument({ content }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});