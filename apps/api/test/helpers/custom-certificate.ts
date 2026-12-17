import type { EventCertificateConfiguration } from '../../src/shared/events/event-certificate-configuration';

// Explicit expectations, independent of the production defaults and normalizer.
export function customCertificate(title = 'Workshop participation') {
  return {
    version: 1,
    layout: 'classic',
    title,
    presentedToLabel: 'Awarded to',
    description: 'Thank you for taking part in our workshop.',
    preparedBy: 'Student activities office',
    hostingInstitution: 'Example University',
    presenter: {
      name: 'Rana Omar',
      professionalTitle: 'Lecturer',
      affiliation: 'Engineering',
    },
    appearance: {
      backgroundColor: '#F0F1F2',
      textColor: '#122334',
      accentColor: '#AB12CD',
      borderStyle: 'double',
    },
    showEventDate: false,
    signOff: {
      name: 'Samir Ali',
      professionalTitle: 'Coordinator',
      affiliation: 'Student activities',
    },
  } satisfies EventCertificateConfiguration;
}
