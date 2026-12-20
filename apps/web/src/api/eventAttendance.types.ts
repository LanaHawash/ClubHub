export type EventAttendanceAccess =
  | 'PRIMARY_ADMIN'
  | 'COLLABORATOR_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP'

export type EventAttendanceStatus =
  | 'PRESENT'
  | 'NOT_RECORDED'
  | 'ABSENT'

export type EventAttendanceMethod =
  | 'QR'
  | 'SHORT_CODE'
  | 'MANUAL'

export type EventAttendanceParticipationType =
  | 'ATTENDEE'
  | 'ORGANIZER'

export type EventAttendanceDeliveryMode =
  | 'IN_PERSON'
  | 'ONLINE'

export type EventAttendanceStudent = {
  fullName: string
  universityId: string
}

export type EventAttendanceParticipant = {
  registrationId: string

  generation: number

  participationType:
    EventAttendanceParticipationType

  student: EventAttendanceStudent | null

  attendanceStatus: EventAttendanceStatus

  method: EventAttendanceMethod | null

  markedAt: string | null
}

export type EventAttendanceSummary = {
  totalConfirmed: number

  presentCount: number

  notRecordedCount: number

  absentCount: number
}

export type EventAttendanceRoster = {
  eventId: string

  title: string

  deliveryMode:
    EventAttendanceDeliveryMode

  access: EventAttendanceAccess

  recordingOpen: boolean

  canFinalize: boolean

  attendanceFinalizedAt: string | null

  certificatesIssuedAt: string | null

  summary: EventAttendanceSummary

  items: EventAttendanceParticipant[]
}

export type RecordQrAttendanceInput = {
  payload: string
}

export type RecordShortCodeAttendanceInput = {
  shortCode: string
}

export type RecordManualAttendanceInput = {
  registrationId: string

  present: boolean
}

export type FinalizeAttendanceResponse = {
  eventId: string

  attendanceFinalizedAt: string

  attendanceFinalizedByAccountId: string

  totalConfirmed: number

  presentCount: number

  absentCount: number

  alreadyFinalized: boolean
}

export type RecordAttendanceResponse = {
  registrationId: string

  generation: number

  status:
    | 'PRESENT'
    | 'NOT_RECORDED'

  alreadyRecorded: boolean

  id?: string

  eventRevision?: number

  participationType?:
    EventAttendanceParticipationType

  method?: EventAttendanceMethod

  markedAt?: string

  markedByAccountId?: string
}