export type CertificatePerson = {
  name: string

  professionalTitle: string | null

  affiliation: string | null
}

export type CertificateLayout =
  | 'classic'
  | 'midnight'
  | 'ribbon'

export type CertificateAppearance = {
  backgroundColor: string

  textColor: string

  accentColor: string

  trimColor?: string

  borderStyle: 'double'
}

export type EventCertificateConfiguration = {
  version: 1

  layout: CertificateLayout

  title: string

  presentedToLabel: string

  description: string | null

  preparedBy: string | null

  hostingInstitution: string | null

  presenter: CertificatePerson | null

  appearance: CertificateAppearance

  showEventDate: boolean

  signOff: CertificatePerson | null
}

export type EventCertificateConfigurationResponse = {
  eventId: string

  certificateConfiguration:
    EventCertificateConfiguration

  locked: boolean

  certificatesIssuedAt: string | null

  canEdit: boolean
}

export type UpdateCertificateConfigurationInput = {
  certificateConfiguration:
    EventCertificateConfiguration
}

export type PreviewCertificateConfigurationInput = {
  certificateConfiguration: EventCertificateConfiguration
  participationType: 'ATTENDEE' | 'ORGANIZER'
}
