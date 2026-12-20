import type { CertificatePdfData } from '../../src/modules/events/certificate-pdf.service';
import { createDefaultCertificateConfiguration } from '../../src/shared/events/event-certificate-configuration';
import { customCertificate } from './custom-certificate';

export const v1 = 'clubhub-certificate-v1';
export const v2 = 'clubhub-certificate-v2';
export const attendee = 'In recognition of your participation in';
export const organizer = 'In recognition of your contribution as an organizer of';

export function sample(overrides: Partial<CertificatePdfData> = {}): CertificatePdfData {
  return {
    id: 'internal-id', certificateNumber: 'CH-2026-0042', recipientName: 'Maya Salem',
    participationType: 'ATTENDEE', templateVersion: v2,
    certificateConfiguration: createDefaultCertificateConfiguration(),
    event: {
      title: 'Optics & Light', startsAt: '2026-12-31T21:59:59Z',
      endsAt: '2026-12-31T22:00:00Z', startDate: null, endDate: null,
    },
    primaryClub: { id: 'private-primary', name: 'Physics Club' },
    collaboratingClubs: [{ id: 'private-partner', name: 'Arts Club' }],
    issuedAt: '2027-01-02T12:00:00Z',
    ...overrides,
  };
}

export function maximumDesign() {
  const design = customCertificate('Title ' + 'T'.repeat(114));
  design.presentedToLabel = 'L'.repeat(80);
  design.description = 'Start\n' + 'Research '.repeat(110) + 'Done';
  design.hostingInstitution = 'H'.repeat(200);
  design.preparedBy = 'P'.repeat(200);
  for (const person of [design.presenter, design.signOff]) {
    person.name = 'N'.repeat(150);
    person.professionalTitle = 'J'.repeat(100);
    person.affiliation = 'A'.repeat(200);
  }
  return design;
}
