import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SaveStudentCvDto } from '../src/modules/student-cv/dto/save-student-cv.dto';
import { createEmptyStudentCvContent as empty } from '../src/modules/student-cv/student-cv.types';
import { StudentCvService } from '../src/modules/student-cv/student-cv.service';
import { Prisma } from '../src/generated/prisma/client';
import * as sourceLocks from
  '../src/modules/student-cv/student-cv-source-lock';
function valid(content: unknown) {
  return (
    validateSync(plainToInstance(SaveStudentCvDto, { version: 0, content }), {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    }).length === 0
  );
}
const person = (fields: object) => ({ ...empty(), personalDetails: fields });
const manual = (fields: object) => ({
  ...empty(),
  manualSections: { ...empty().manualSections, ...fields },
});
const job = () => ({ id: randomUUID(), title: 'QA', ongoing: false });
const school = () => ({
  id: randomUUID(),
  institution: 'Uni',
  qualification: 'BA',
  ongoing: false,
});
const cert = () => ({ id: randomUUID(), title: 'Award' });
const selection = () => ({ sourceId: randomUUID() });
const selected = (key: string, value: unknown) => ({
  ...empty(),
  verifiedSelections: { ...empty().verifiedSelections, [key]: value },
});
describe('CV wire boundaries', () => {
  for (const [section, make, limits] of [
    [
      'projects',
      job,
      { title: 150, organization: 200, location: 150, description: 2000 },
    ],
    [
      'education',
      school,
      {
        institution: 200,
        qualification: 150,
        fieldOfStudy: 150,
        description: 2000,
      },
    ],
    [
      'certifications',
      cert,
      { title: 150, issuer: 200, description: 2000, credentialUrl: 2048 },
    ],
    ['languages', () => ({ name: 'en' }), { name: 100, proficiency: 100 }],
    [
      'personalDetails',
      () => ({}),
      {
        summary: 2000,
        phone: 40,
        linkedInUrl: 2048,
        portfolioUrl: 2048,
        githubUrl: 2048,
      },
    ],
    ['memberships', selection, { description: 2000 }],
    ['skills', () => ({}), { skill: 100 }],
  ] as const) {
    for (const [field, n] of Object.entries(limits)) {
      it(section + '.' + field + ' exact maximum and overflow', () => {
        const prefix =
          field === 'linkedInUrl'
            ? 'https://linkedin.com/in/'
           : field === 'githubUrl'
  ? 'https://github.com/student?ref='
              : field.endsWith('Url')
                ? 'https://example.org/'
                : '';
        for (const size of [n, n + 1]) {
          const value = prefix.padEnd(size, 'x'),
            row = { ...make(), [field]: value };
          expect(
            valid(
              section === 'personalDetails'
                ? person(row)
                : section === 'memberships'
                  ? selected(section, [row])
                  : manual({ [section]: [section === 'skills' ? value : row] }),
            ),
          ).toBe(size === n);
        }
      });
    }
  }
  it('applies email syntax length cap even below field limit', () => {
    const email =
      'a'.repeat(64) +
      '@' +
      ('b'.repeat(63) + '.').repeat(2) +
      'c'.repeat(57) +
      '.org';
    expect(email.length).toBe(254);
    expect(valid(person({ contactEmail: email }))).toBe(true);
    expect(valid(person({ contactEmail: email + 's' }))).toBe(false);
  });
  for (const key of Object.keys(empty().manualSections)) {
    it(key + ' capacity and malformed elements', () => {
      const n = key === 'languages' ? 20 : 50;
      const rows = Array.from({ length: n + 1 }, (_, i) =>
        key === 'languages'
          ? { name: String(i) }
          : key === 'skills'
            ? String(i)
            : key === 'education'
              ? school()
              : key === 'certifications'
                ? cert()
                : job(),
      );
      expect(valid(manual({ [key]: rows.slice(1) }))).toBe(true);
      for (const value of [rows, [null], [[]], {}, null])
        expect(valid(manual({ [key]: value }))).toBe(false);
    });
  }
  for (const key of Object.keys(empty().verifiedSelections)) {
    it(key + ' capacity, ownership fields and normalized duplicates', () => {
      const rows = Array.from({ length: 101 }, selection);
      expect(valid(selected(key, rows.slice(1)))).toBe(true);
      for (const value of [
        rows,
        [null],
        [[]],
        {},
        [rows[0], { sourceId: rows[0].sourceId.toUpperCase() }],
        ...['title', 'startDate', 'studentId'].map((k) => [
          { ...selection(), [k]: 'forged' },
        ]),
      ])
        expect(valid(selected(key, value))).toBe(false);
    });
  }
  it.each([
    'https:///',
    'https://[bad',
    'https://user@host',
    'file:///tmp',
    'javascript:alert(1)',
    'https://x\\evil',
    'https://x:99999',
  ])('rejects %s', (portfolioUrl) =>
    expect(valid(person({ portfolioUrl }))).toBe(false),
  );
  it.each(['https://linkedin.com/in/%ZZ', 'https://linkedin.com/in/a%2Fb'])(
    'rejects malformed or encoded separator in profile %s',
    (linkedInUrl) => expect(valid(person({ linkedInUrl }))).toBe(false),
  );
 it('validates GitHub profile usernames and reserved routes', () => {
  for (const username of [
    'student',
    'student-developer',
    'a'.repeat(39),
  ]) {
    expect(
      valid(person({
        githubUrl: `https://github.com/${username}`,
      })),
    ).toBe(true);
  }

  for (const username of [
    'a'.repeat(40),
    '-student',
    'student-',
    'student--developer',
    'login',
    'LOGIN',
    'settings',
  ]) {
    expect(
      valid(person({
        githubUrl: `https://github.com/${username}`,
      })),
    ).toBe(false);
  }
});
  it.each(['\u0000', '\u000b', '\u007f'])('rejects embedded control %j', (x) =>
    expect(valid(person({ summary: 'x' + x + 'z' }))).toBe(false),
  );
  it.each(['\ud800', '\udfff'])(
    'rejects unpaired surrogate %j before JSONB persistence',
    (summary) => expect(valid(person({ summary }))).toBe(false),
  );
  it('enforces document-compatible Unicode while preserving multilingual text', () => {
  for (const summary of [
    '\ufffe',
    '\uffff',
    '\ufffe\uffff',
    '\ufdd0',
  ]) {
    expect(valid(person({ summary }))).toBe(false);
  }

  for (const summary of [
    'Software engineering student',
    'طالبة هندسة الحاسوب',
    'Développeuse',
    'Student 👩‍💻',
    '𐐀',
  ]) {
    expect(valid(person({ summary }))).toBe(true);
  }

  expect(
    valid(manual({ skills: ['é', 'e\u0301'] })),
  ).toBe(true);

  expect(
    valid(manual({
      languages: [{ name: 'É' }, { name: 'é' }],
    })),
  ).toBe(false);
});
  it('rejects invalid certification and education dates', () => {
    expect(
      valid(
        manual({ certifications: [{ ...cert(), issuedDate: '2025-02-29' }] }),
      ),
    ).toBe(false);
    for (const ongoing of [true, false])
      expect(
        valid(
          manual({
            education: [
              {
                ...school(),
                ongoing,
                startDate: '2025-01-01',
                endDate: '2024-12-31',
              },
            ],
          }),
        ),
      ).toBe(false);
  });
});
it(
  'propagates an unrelated unique failure rather than reporting a stale version',
  async () => {
    const error =
      new Prisma.PrismaClientKnownRequestError(
        'collision',
        {
          code: 'P2002',
          clientVersion: 'test',
          meta: {
            target: ['id'],
          },
        },
      );

    const studentId = randomUUID();

    const tx = {
      studentCvDraft: {
        findUnique: async () => null,

        create: async () => {
          throw error;
        },
      },
    };

    const lock = jest
      .spyOn(sourceLocks, 'lockStudentCvSources')
      .mockResolvedValue(undefined);

    try {
      const cv = new StudentCvService(
        {
          $transaction: async (
            operation: (
              transaction: typeof tx,
            ) => Promise<unknown>,
          ) => operation(tx),
        } as never,

        {
          getStudentId: async () => studentId,

          getSources: async () => ({
            ...empty().verifiedSelections,
            warnings: [],
          }),
        } as never,
      );

      await expect(
        cv.saveDraft(
          randomUUID(),
          {
            version: 0,
            content: empty(),
          },
        ),
      ).rejects.toBe(error);

      expect(lock).toHaveBeenCalledTimes(1);
    } finally {
      lock.mockRestore();
    }
  },
);
