/**
 * Editable event-level certificate configuration.
 *
 * Recipient identities and authoritative event information
 * are supplied by ClubHub during certificate issuance.
 */

import { BadRequestException } from '@nestjs/common';
export type CertificateLayout =
  | 'classic'
  | 'midnight'
  | 'ribbon';

export interface EventCertificateConfiguration {
  version: 1;

  layout: CertificateLayout;

  title: string;

  presentedToLabel: string;

  description: string | null;

  preparedBy: string | null;

  hostingInstitution: string | null;

  presenter: {
    name: string;
    professionalTitle: string | null;
    affiliation: string | null;
  } | null;

  appearance: {
    backgroundColor: string;
    textColor: string;
    accentColor: string;
    trimColor?: string;
    borderStyle: string;
  };

  showEventDate: boolean;

  signOff: {
    name: string;
    professionalTitle: string | null;
    affiliation: string | null;
  } | null;
}

export const DEFAULT_EVENT_CERTIFICATE_CONFIGURATION:
  Readonly<EventCertificateConfiguration> = {
    version: 1,

    layout: 'classic',

    title: 'Certificate of Participation',

    presentedToLabel: 'Presented to',

    description: null,

    preparedBy: null,

    hostingInstitution: null,

    presenter: null,

    appearance: {
      backgroundColor: '#FFFDF7',
      textColor: '#1A1028',
      accentColor: '#8A5A24',
      borderStyle: 'double',
    },

    showEventDate: true,

    signOff: null,
  };

function invalidConfiguration(field: string): never {
  throw new BadRequestException({
    code: 'INVALID_CERTIFICATE_CONFIGURATION',

    message: `Invalid certificate configuration: ${field}.`,
  });
}

function readObject(
  value: unknown,
  field: string,
  allowedKeys: readonly string[],
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    invalidConfiguration(field);
  }

  const object = value as Record<string, unknown>;

  for (const key of Object.keys(object)) {
    if (!allowedKeys.includes(key)) {
      invalidConfiguration(`${field}.${key}`);
    }
  }

  return object;
}

function requiredText(
  value: unknown,
  field: string,
  maxLength: number,
): string {
  if (typeof value !== 'string') {
    invalidConfiguration(field);
  }

  const normalized = value.trim();

  if (
    normalized.length === 0 ||
    normalized.length > maxLength ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u
      .test(normalized)
  ) {
    invalidConfiguration(field);
  }

  return normalized;
}

function optionalText(
  value: unknown,
  field: string,
  maxLength: number,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value === 'string' &&
    value.trim() === ''
  ) {
    return null;
  }

  return requiredText(value, field, maxLength);
}

function readColor(
  value: unknown,
  field: string,
): string {
  if (
    typeof value !== 'string' ||
    !/^#[0-9A-Fa-f]{6}$/.test(value)
  ) {
    invalidConfiguration(field);
  }

  return value.toUpperCase();
}

function readPerson(
  value: unknown,
  field: string,
): {
  name: string;
  professionalTitle: string | null;
  affiliation: string | null;
} | null {
  if (value === null || value === undefined) {
    return null;
  }

  const person = readObject(
    value,
    field,
    [
      'name',
      'professionalTitle',
      'affiliation',
    ],
  );

  return {
    name: requiredText(
      person.name,
      `${field}.name`,
      150,
    ),

    professionalTitle: optionalText(
      person.professionalTitle,
      `${field}.professionalTitle`,
      100,
    ),

    affiliation: optionalText(
      person.affiliation,
      `${field}.affiliation`,
      200,
    ),
  };
}

export function createDefaultCertificateConfiguration():
  EventCertificateConfiguration {
  return structuredClone(
    DEFAULT_EVENT_CERTIFICATE_CONFIGURATION,
  );
}

export function normalizeCertificateConfiguration(
  value: unknown,
): EventCertificateConfiguration {
  const config = readObject(
    value,
    'certificateConfiguration',
    [
      'version',
      'layout',
      'title',
      'presentedToLabel',
      'description',
      'preparedBy',
      'hostingInstitution',
      'presenter',
      'appearance',
      'showEventDate',
      'signOff',
    ],
  );

  if (config.version !== 1) {
    invalidConfiguration('version');
  }

  if (typeof config.showEventDate !== 'boolean') {
    invalidConfiguration('showEventDate');
  }

  const appearance = readObject(
    config.appearance,
    'appearance',
    [
      'backgroundColor',
      'textColor',
      'accentColor',
      'trimColor',
      'borderStyle',
    ],
  );

  const layout = requiredText(
    config.layout,
    'layout',
    50,
  );

  const borderStyle = requiredText(
    appearance.borderStyle,
    'appearance.borderStyle',
    50,
  );

  if (
    layout !== 'classic' &&
    layout !== 'midnight' &&
    layout !== 'ribbon'
  ) {
    invalidConfiguration('layout');
  }

  if (borderStyle !== 'double') {
    invalidConfiguration('appearance.borderStyle');
  }

  return {
    version: 1,

    layout,

    title: requiredText(
      config.title,
      'title',
      120,
    ),

    presentedToLabel: requiredText(
      config.presentedToLabel,
      'presentedToLabel',
      80,
    ),

    description: optionalText(
      config.description,
      'description',
      1000,
    ),

    preparedBy: optionalText(
      config.preparedBy,
      'preparedBy',
      200,
    ),

    hostingInstitution: optionalText(
      config.hostingInstitution,
      'hostingInstitution',
      200,
    ),

    presenter: readPerson(
      config.presenter,
      'presenter',
    ),

    appearance: {
      backgroundColor: readColor(
        appearance.backgroundColor,
        'appearance.backgroundColor',
      ),

      textColor: readColor(
        appearance.textColor,
        'appearance.textColor',
      ),

      accentColor: readColor(
        appearance.accentColor,
        'appearance.accentColor',
      ),

      ...(appearance.trimColor === undefined
        ? {}
        : {
            trimColor: readColor(
              appearance.trimColor,
              'appearance.trimColor',
            ),
          }),

      borderStyle,
    },

    showEventDate: config.showEventDate,

    signOff: readPerson(
      config.signOff,
      'signOff',
    ),
  };
}

/**
 * Resolves certificate configuration when ordinary event
 * content changes the certificate-enabled setting.
 *
 * Existing configurations are preserved while certificates
 * remain enabled.
 *
 * Disabling certificates removes the editable configuration.
 */
export function resolveEventCertificateConfiguration(
  issuesCertificate: boolean,

  existingConfiguration: unknown,
): EventCertificateConfiguration | null {
  if (!issuesCertificate) {
    return null;
  }

  return normalizeCertificateConfiguration(
    existingConfiguration ??
      createDefaultCertificateConfiguration(),
  );
}