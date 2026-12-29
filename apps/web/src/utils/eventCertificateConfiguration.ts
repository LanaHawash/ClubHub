import type {
  CertificateLayout,
  CertificatePerson,
  EventCertificateConfiguration,
} from '../api/eventCertificateConfiguration.types'

export const CERTIFICATE_FIELD_LIMITS = {
  title: 120,

  presentedToLabel: 80,

  description: 1000,

  preparedBy: 200,

  hostingInstitution: 200,

  personName: 150,

  professionalTitle: 100,

  affiliation: 200,
} as const

function optionalText(
  value: string | null,
): string | null {
  return value?.trim() || null
}

function normalizePerson(
  person: CertificatePerson | null,
): CertificatePerson | null {
  if (!person) {
    return null
  }

  return {
    name: person.name.trim(),

    professionalTitle:
      optionalText(person.professionalTitle),

    affiliation:
      optionalText(person.affiliation),
  }
}

export function normalizeCertificateConfigurationInput(
  configuration: EventCertificateConfiguration,
): EventCertificateConfiguration {
  return {
    ...configuration,

    title: configuration.title.trim(),

    presentedToLabel:
      configuration.presentedToLabel.trim(),

    description:
      optionalText(configuration.description),

    preparedBy:
      optionalText(configuration.preparedBy),

    hostingInstitution:
      optionalText(configuration.hostingInstitution),

    presenter:
      normalizePerson(configuration.presenter),

    signOff:
      normalizePerson(configuration.signOff),

    appearance: {
      ...configuration.appearance,

      backgroundColor:
        configuration.appearance.backgroundColor.toUpperCase(),

      textColor:
        configuration.appearance.textColor.toUpperCase(),

      accentColor:
        configuration.appearance.accentColor.toUpperCase(),

      ...(configuration.appearance.trimColor === undefined
        ? {}
        : {
            trimColor: configuration.appearance.trimColor.toUpperCase(),
          }),
    },
  }
}

function validateText(
  errors: Record<string, string>,
  field: string,
  label: string,
  value: string | null,
  limit: number,
  required = false,
) {
  const normalized = value?.trim() ?? ''

  if (required && !normalized) {
    errors[field] = `${label} is required.`

    return
  }

  if (normalized.length > limit) {
    errors[field] =
      `${label} must not exceed ${limit} characters.`

    return
  }

  if (
    [...normalized].some(character => {
      const code = character.charCodeAt(0)

      return (
        code <= 8 ||
        code === 11 ||
        code === 12 ||
        (code >= 14 && code <= 31) ||
        code === 127
      )
    })
  ) {
    errors[field] =
      `${label} contains unsupported characters.`
  }
}

function validatePerson(
  errors: Record<string, string>,
  field: string,
  label: string,
  person: CertificatePerson | null,
) {
  if (!person) return

  validateText(
    errors,
    `${field}.name`,
    `${label} name`,
    person.name,
    CERTIFICATE_FIELD_LIMITS.personName,
    true,
  )

  validateText(
    errors,
    `${field}.professionalTitle`,
    `${label} professional title`,
    person.professionalTitle,
    CERTIFICATE_FIELD_LIMITS.professionalTitle,
  )

  validateText(
    errors,
    `${field}.affiliation`,
    `${label} affiliation`,
    person.affiliation,
    CERTIFICATE_FIELD_LIMITS.affiliation,
  )
}

export function validateCertificateConfigurationInput(
  configuration: EventCertificateConfiguration,
): Record<string, string> {
  const errors: Record<string, string> = {}

  validateText(
    errors,
    'title',
    'Certificate title',
    configuration.title,
    CERTIFICATE_FIELD_LIMITS.title,
    true,
  )

  validateText(
    errors,
    'presentedToLabel',
    'Presented-to label',
    configuration.presentedToLabel,
    CERTIFICATE_FIELD_LIMITS.presentedToLabel,
    true,
  )

  validateText(
    errors,
    'description',
    'Description',
    configuration.description,
    CERTIFICATE_FIELD_LIMITS.description,
  )

  validateText(
    errors,
    'preparedBy',
    'Prepared by',
    configuration.preparedBy,
    CERTIFICATE_FIELD_LIMITS.preparedBy,
  )

  validateText(
    errors,
    'hostingInstitution',
    'Hosting institution',
    configuration.hostingInstitution,
    CERTIFICATE_FIELD_LIMITS.hostingInstitution,
  )

  validatePerson(
    errors,
    'presenter',
    'Presenter',
    configuration.presenter,
  )

  validatePerson(
    errors,
    'signOff',
    'Signature',
    configuration.signOff,
  )

  const colors = [
    'backgroundColor',
    'textColor',
    'accentColor',
  ] as const

  for (const field of colors) {
    if (
      !/^#[0-9A-Fa-f]{6}$/.test(
        configuration.appearance[field],
      )
    ) {
      errors[`appearance.${field}`] =
        'Enter a valid six-digit hexadecimal color.'
    }
  }

  if (
    configuration.appearance.trimColor !== undefined &&
    !/^#[0-9A-Fa-f]{6}$/.test(configuration.appearance.trimColor)
  ) {
    errors['appearance.trimColor'] =
      'Enter a valid six-digit hexadecimal color.'
  }

  if (
    configuration.layout !== 'classic' &&
    configuration.layout !== 'midnight' &&
    configuration.layout !== 'ribbon'
  ) {
    errors.layout = 'Select a supported certificate layout.'
  }

  return errors
}

export function createDefaultCertificateConfiguration(): EventCertificateConfiguration {
  return {
    version: 1,
    layout: 'classic',
    title: 'Certificate of Participation',
    presentedToLabel: 'Presented to',
    description: null,
    preparedBy: null,
    hostingInstitution: null,
    presenter: null,
    signOff: null,
    appearance: {
      backgroundColor: '#FFFDF7',
      textColor: '#1A1028',
      accentColor: '#8A5A24',
      borderStyle: 'double',
    },
    showEventDate: true,
  }
}

export function applyCertificateLayoutPreset(
  configuration: EventCertificateConfiguration,
  layout: CertificateLayout,
): EventCertificateConfiguration {
  const classic = createDefaultCertificateConfiguration().appearance
  const appearance = {
    classic,
    midnight: {
      ...classic,
      backgroundColor: '#292A29',
      textColor: '#FFF9EF',
      accentColor: '#D4AF37',
    },
    ribbon: { ...classic, accentColor: '#8A1C3B' },
  }[layout]

  return { ...configuration, layout, appearance }
}

// Use the same canonical form for dirty checks and preview requests.
export function certificateConfigurationKey(configuration: EventCertificateConfiguration): string {
  return JSON.stringify(normalizeCertificateConfigurationInput(configuration), (_, value: unknown) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
    const record = value as Record<string, unknown>
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]))
  })
}

export function equalCertificateConfigurations(
  left: EventCertificateConfiguration,
  right: EventCertificateConfiguration,
): boolean {
  return certificateConfigurationKey(left) === certificateConfigurationKey(right)
}
