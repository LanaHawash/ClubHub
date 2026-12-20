import type { EventCertificateConfiguration } from './eventCertificateConfiguration.types'

export type CertificateParticipationType =
  | 'ATTENDEE'
  | 'ORGANIZER'

export type EventCertificateState =
  | 'NOT_APPLICABLE'
  | 'NOT_FINALIZED'
  | 'FINALIZED'
  | 'ISSUED'

export type CertificatePagination = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export type CertificateClub = {
  id: string
  name: string
}

export type CertificateEvent = {
  id: string
  title: string
  category: string
  startsAt: string
  endsAt: string | null
  startDate: string | null
  endDate: string | null
}

export type EventCertificateAccess =
  | 'PRIMARY_ADMIN'
  | 'COLLABORATOR_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP'

export type EventCertificateItem = {
  id: string
  certificateNumber: string
  recipientName: string
  participationType: CertificateParticipationType
  issuedAt: string
}

export type EventCertificateOverview = {
  eventId: string
  eventTitle: string
  access: EventCertificateAccess
  state: EventCertificateState
  canIssue: boolean
  concluded: boolean
  attendanceFinalizedAt: string | null
  certificatesIssuedAt: string | null
  summary: {
    eligibleCount: number | null
    issuedCount: number
  }
  items: EventCertificateItem[]
  pagination: CertificatePagination
}

export type CertificateIssuanceResponse = {
  eventId: string
  issuedAt: string
  issuedByAccountId: string | null
  issuedCount: number
  alreadyIssued: boolean
}

export type StudentCertificateItem = {
  id: string
  certificateNumber: string
  event: CertificateEvent
  participationType: CertificateParticipationType
  primaryClub: CertificateClub
  issuedAt: string
  documentAvailable: boolean
}

export type StudentCertificateList = {
  items: StudentCertificateItem[]
  pagination: CertificatePagination
}

export type StudentCertificateDetail =
  StudentCertificateItem & {
    recipientName: string
    collaboratingClubs: CertificateClub[]
    templateVersion: string
    certificateConfiguration?:
      EventCertificateConfiguration
  }
