import { eventRequest } from './events'

import type {
  EventAttendanceRoster,
  RecordQrAttendanceInput,
  RecordShortCodeAttendanceInput,
  RecordManualAttendanceInput,
  FinalizeAttendanceResponse,
  RecordAttendanceResponse,
} from './eventAttendance.types'

function attendancePath(
  eventId: string,
): string {
  return `/events/${encodeURIComponent(eventId)}/attendance`
}

export function getEventAttendance(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
): Promise<EventAttendanceRoster> {
  return eventRequest<EventAttendanceRoster>(
    attendancePath(eventId),
    {
      accessToken,
      signal,
    },
  )
}

export function recordQrAttendance(
  accessToken: string,
  eventId: string,
  input: RecordQrAttendanceInput,
) {
  return eventRequest<RecordAttendanceResponse>(
    `${attendancePath(eventId)}/qr`,
    {
      method: 'POST',
      accessToken,
      body: input,
    },
  )
}

export function recordShortCodeAttendance(
  accessToken: string,
  eventId: string,
  input: RecordShortCodeAttendanceInput,
) {
  return eventRequest<RecordAttendanceResponse>(
    `${attendancePath(eventId)}/short-code`,
    {
      method: 'POST',
      accessToken,
      body: input,
    },
  )
}

export function recordManualAttendance(
  accessToken: string,
  eventId: string,
  input: RecordManualAttendanceInput,
) {
  return eventRequest<RecordAttendanceResponse>(
    `${attendancePath(eventId)}/manual`,
    {
      method: 'POST',
      accessToken,
      body: input,
    },
  )
}

export function finalizeEventAttendance(
  accessToken: string,
  eventId: string,
): Promise<FinalizeAttendanceResponse> {
  return eventRequest<FinalizeAttendanceResponse>(
    `${attendancePath(eventId)}/finalize`,
    {
      method: 'POST',
      accessToken,
    },
  )
}