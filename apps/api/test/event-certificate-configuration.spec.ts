import { BadRequestException } from '@nestjs/common';
import {
  createDefaultCertificateConfiguration as defaults,
  normalizeCertificateConfiguration as normalize,
  resolveEventCertificateConfiguration as resolve,
} from '../src/shared/events/event-certificate-configuration';
import { buildCertificateSnapshot, type CertificateSnapshotInput } from '../src/shared/events/event-certificate-snapshot';
import { customCertificate } from './helpers/custom-certificate';

function invalid(value: unknown) {
  try {
    normalize(value);
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      code: 'INVALID_CERTIFICATE_CONFIGURATION',
    });
    return;
  }
  throw new Error('Invalid certificate configuration was accepted');
}

describe('Certificate configuration validation', () => {
  it('creates independent defaults including the nested appearance', () => {
    const first = defaults();
    const second = defaults();
    first.title = 'Changed';
    first.appearance.backgroundColor = '#000000';
    expect(second).toEqual({
      version: 1, layout: 'classic', title: 'Certificate of Participation',
      presentedToLabel: 'Presented to', description: null, preparedBy: null,
      hostingInstitution: null, presenter: null, signOff: null, showEventDate: true,
      appearance: {
        backgroundColor: '#FFFDF7', textColor: '#1A1028',
        accentColor: '#8A5A24', borderStyle: 'double',
      },
    });
    expect(defaults()).toEqual(second);
  });

  it('normalizes a complete design without mutating or sharing input objects', () => {
    const raw = customCertificate('  شهادة مشاركة – Workshop  ');
    raw.presenter.name = '  Rana Omar ';
    raw.signOff.affiliation = ' Student activities ';
    raw.appearance.accentColor = '#ab12cd';
    const original = structuredClone(raw);
    const result = normalize(raw);
    expect(result).toEqual(customCertificate('شهادة مشاركة – Workshop'));
    expect(raw).toEqual(original);
    for (const key of ['appearance', 'presenter', 'signOff'] as const) {
      expect(result[key]).not.toBe(raw[key]);
    }
  });

  it('canonicalizes omitted, null and blank optional fields', () => {
    const { presenter, signOff, ...rest } = defaults();
    expect(normalize({ ...rest, description: '  ', preparedBy: undefined,
      hostingInstitution: null })).toEqual(defaults());
    expect(normalize({ ...rest, presenter, signOff })).toEqual(defaults());
  });

  it.each(['presenter', 'signOff'] as const)('validates optional %s independently', key => {
    expect(normalize({ ...defaults(), [key]: { name: '  Jane ' } })[key]).toEqual({
      name: 'Jane', professionalTitle: null, affiliation: null,
    });
    for (const person of [[], false, {}, { name: ' ' }, { name: 1 },
      { name: 'Jane', affiliation: [] }, { name: 'Jane', professionalTitle: 1 },
      { name: 'Jane', recipientId: 'untrusted' }]) {
      invalid({ ...defaults(), [key]: person });
    }
  });

  it.each([
    ['title', 120], ['presentedToLabel', 80], ['description', 1000],
    ['preparedBy', 200], ['hostingInstitution', 200],
    ['presenter.name', 150], ['presenter.professionalTitle', 100],
    ['presenter.affiliation', 200], ['signOff.name', 150],
    ['signOff.professionalTitle', 100], ['signOff.affiliation', 200],
  ] as const)('enforces the normalized limit for %s', (path, limit) => {
    function withValue(value: unknown) {
      const input = customCertificate();
      const [parent, field] = path.split('.');
      if (parent === 'presenter' || parent === 'signOff') {
        return { ...input, [parent]: { ...input[parent], [field]: value } };
      }
      return { ...input, [parent]: value };
    }
    const max = 'A'.repeat(limit);
    expect(normalize(withValue(' ' + max + ' '))).toEqual(withValue(max));
    for (const bad of [max + 'A', 42, 'a\u0000b', 'a\u007fb']) invalid(withValue(bad));
  });

  it('rejects nonobjects, unsupported identifiers, missing fields and coercions', () => {
    for (const value of [null, undefined, false, 1, 'classic', [], {}]) invalid(value);
    for (const patch of [
      { version: 2 }, { version: '1' }, { showEventDate: 'false' }, { showEventDate: 1 },
      { layout: 'unregistered' }, { title: ' ' }, { presentedToLabel: '' },
      { appearance: null }, { appearance: [] }, { appearance: {} },
      { appearance: { ...defaults().appearance, borderStyle: 'unsupported' } },
      { appearance: { ...defaults().appearance, image: 'hidden' } },
    ]) invalid({ ...defaults(), ...patch });
    for (const key of ['version', 'layout', 'title', 'presentedToLabel', 'appearance', 'showEventDate']) {
      invalid({ ...defaults(), [key]: undefined });
    }
  });

  it.each(['textColor', 'backgroundColor', 'accentColor'] as const)(
    'requires a six-digit hex %s', key => {
      const input = (value: unknown) => ({
        ...defaults(), appearance: { ...defaults().appearance, [key]: value },
      });
      expect(normalize(input('#abc123')).appearance[key]).toBe('#ABC123');
      for (const value of ['#abc', 'abcdef', '#12345678', '#00000Z', 'red', null, 123456]) {
        invalid(input(value));
      }
    },
  );

  it.each(['recipientName', 'recipient', 'studentId', 'accountId', 'eventTitle',
    'eventDate', 'primaryClub', 'collaboratingClubs', 'participationType', 'templateVersion'])(
    'rejects client control of %s', key => invalid({ ...customCertificate(), [key]: 'override' }),
  );

  it('preserves enabled designs, clears disabled designs and defaults on re-enable', () => {
    expect(resolve(true, customCertificate())).toEqual(customCertificate());
    expect(resolve(false, customCertificate())).toBeNull();
    expect(resolve(true, null)).toEqual(defaults());
    expect(() => resolve(true, { version: 99 })).toThrow(BadRequestException);
  });
});

describe('Certificate snapshot versions', () => {
  const input: CertificateSnapshotInput = {
    certificateNumber: 'CH-test', recipientAccountId: 'account', recipientStudentId: 'student',
    recipientName: 'Official Name', eventId: 'event', eventTitle: 'Official title',
    eventCategory: 'WORKSHOP', eventRevision: 3,
    startsAt: new Date('2026-12-16T10:00:00Z'), endsAt: null,
    startDate: new Date('2026-12-16T00:00:00Z'), endDate: null,
    participationType: 'ORGANIZER', registrationId: 'registration', generation: 2,
    attendanceId: 'attendance', attendanceMarkedAt: new Date('2026-12-16T10:05:00Z'),
    primaryClub: { id: 'p', name: 'Primary' }, collaboratingClubs: [{ id: 'c', name: 'Partner' }],
    issuedAt: new Date('2026-12-17T12:00:00Z'), templateVersion: 'clubhub-certificate-v1',
  };

  it('keeps legacy records free of invented design data', () => {
    const legacy = buildCertificateSnapshot(input);
    expect(legacy.version).toBe(1);
    expect(legacy).not.toHaveProperty('certificateConfiguration');
  });

  it('adds only version and design while retaining authoritative dates even when hidden', () => {
    const certificateConfiguration = customCertificate();
    const result = buildCertificateSnapshot({ ...input, certificateConfiguration });
    expect(result).toEqual({ ...buildCertificateSnapshot(input), version: 2, certificateConfiguration });
    expect(result.event).toMatchObject({ startDate: '2026-12-16', endsAt: null, endDate: null });
  });
});
