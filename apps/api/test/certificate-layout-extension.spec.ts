import { BadRequestException } from '@nestjs/common';
import {
  createDefaultCertificateConfiguration,
  normalizeCertificateConfiguration as normalize,
} from '../src/shared/events/event-certificate-configuration';
import {
  buildCertificateSnapshot,
  type CertificateSnapshotInput,
} from '../src/shared/events/event-certificate-snapshot';
import { customCertificate } from './helpers/custom-certificate';
import { v1, v2 } from './helpers/certificate-rendering-samples';

const legacy = {
  version: 1, layout: 'classic', title: 'Certificate of Participation',
  presentedToLabel: 'Presented to', description: null, preparedBy: null,
  hostingInstitution: null, presenter: null, signOff: null, showEventDate: true,
  appearance: {
    backgroundColor: '#FFFDF7', textColor: '#1A1028',
    accentColor: '#8A5A24', borderStyle: 'double',
  },
};

const input = (extra: object) => ({
  ...legacy, appearance: { ...legacy.appearance, ...extra },
});

const date = new Date('2026-12-18T10:00:00Z');
const issued: CertificateSnapshotInput = {
  certificateNumber: 'CH-42', recipientAccountId: 'account',
  recipientStudentId: 'student', recipientName: 'Maya Salem',
  eventId: 'event', eventTitle: 'Optics', eventCategory: 'WORKSHOP',
  eventRevision: 3, startsAt: date, endsAt: null, startDate: null, endDate: null,
  participationType: 'ATTENDEE', registrationId: 'registration', generation: 2,
  attendanceId: 'attendance', attendanceMarkedAt: date, issuedAt: date,
  primaryClub: { id: 'club', name: 'Physics' }, collaboratingClubs: [],
  templateVersion: v1,
};

describe('Certificate layout configuration', () => {
  it('retains the original defaults and omitted trim key', () => {
    expect(createDefaultCertificateConfiguration()).toStrictEqual(legacy);
    expect(normalize(legacy)).toStrictEqual(legacy);
    expect(normalize(customCertificate())).toStrictEqual(customCertificate());
    expect(normalize(legacy).appearance).not.toHaveProperty('trimColor');
  });

  it.each(['classic', 'midnight', 'ribbon'])('accepts %s and snapshots the complete design', layout => {
    const original = { ...input({ trimColor: '#ab12cd' }), layout };
    const before = structuredClone(original);
    const configuration = normalize(original);
    expect(original).toStrictEqual(before);
    expect(configuration).toStrictEqual({ ...input({ trimColor: '#AB12CD' }), layout });
    const snapshot = buildCertificateSnapshot({
      ...issued, templateVersion: v2, certificateConfiguration: configuration,
    });
    expect(snapshot).toStrictEqual({
      ...buildCertificateSnapshot(issued), version: 2, templateVersion: v2,
      certificateConfiguration: { ...input({ trimColor: '#AB12CD' }), layout },
    });
  });

  it('keeps historical v1 and untrimmed v2 payloads distinct', () => {
    const old = buildCertificateSnapshot(issued);
    expect(old).toMatchObject({ version: 1, templateVersion: v1 });
    expect(old).not.toHaveProperty('certificateConfiguration');
    expect(buildCertificateSnapshot({
      ...issued, templateVersion: v2, certificateConfiguration: normalize(legacy),
    })).toStrictEqual({ ...old, templateVersion: v2, version: 2, certificateConfiguration: legacy });
  });

  it.each([null, '#123', '123456', '#12345678', '#GG0000', 123, false])(
    'rejects invalid trim %p', trimColor => {
      expect(() => normalize(input({ trimColor }))).toThrow(BadRequestException);
    },
  );

  it.each([{ borderStyle: 'solid' }, { ribbonWidth: 12 }])('rejects appearance %p', extra => {
    expect(() => normalize(input(extra))).toThrow(BadRequestException);
  });

  it.each([{ layout: 'custom' }, { recipientName: 'Fake' }, { eventTitle: 'Fake' }])(
    'rejects unsupported or authoritative fields %p', extra => {
      expect(() => normalize({ ...legacy, ...extra })).toThrow(BadRequestException);
    },
  );
});
