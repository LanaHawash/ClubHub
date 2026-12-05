import type {
  CreateEventInput,
  SaveEventInput,
  ManagementEvent,
  ManagementEventQuery,
  PublicEvent,
  PublicEventQuery,
  StudentEventQuote,
  EventPage,
  EventInvitation,
  EventInvitationQuery,
  EventApprovalHistory,
  UpdateMeetingLinkInput,
} from './events.types'
import type {
  PendingEventApproval,
  StaffApprovalDecision,
  StaffApprovalQuery,
  StaffApprovalHistoryQuery,
  ApproveEventInput,
  RejectEventInput,
} from './eventApprovals.types'

export class EventApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details: unknown

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: unknown,
  ) {
    super(message)

    this.name = 'EventApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  accessToken?: string
  body?: unknown
  signal?: AbortSignal
}

async function eventRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers()

  if (options.accessToken) {
    headers.set(
      'Authorization',
      `Bearer ${options.accessToken}`,
    )
  }

  let body: BodyInit | undefined

  if (options.body instanceof FormData) {
    body = options.body
  } else if (options.body !== undefined) {
    headers.set(
      'Content-Type',
      'application/json',
    )

    body = JSON.stringify(options.body)
  }

  const response = await fetch(
    `/api${path}`,
    {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: options.signal,
      cache: 'no-store',
    },
  )

  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as {
      message?: string | string[]
      code?: string
    }

    const message = Array.isArray(data.message)
      ? data.message.join(' ')
      : data.message

    throw new EventApiError(
      message || `Event request failed (${response.status}).`,
      response.status,
      data.code,
      data,
    )
  }

  if (response.status === 204) {
    return undefined as T
  }

  return response.json() as Promise<T>
}

function queryString(
  query: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(key, String(value))
    }
  }

  const encoded = params.toString()

  return encoded ? `?${encoded}` : ''
}

const id = encodeURIComponent

// PUBLIC EVENTS

export function getPublicEvents(
  query: PublicEventQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<PublicEvent[]>(
    `/events${queryString(query)}`,
    { signal },
  )
}

export function getPublicEvent(
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<PublicEvent>(
    `/events/${id(eventId)}`,
    { signal },
  )
}

export function getClubPublicEvents(
  clubId: string,
  query: PublicEventQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<PublicEvent[]>(
    `/clubs/${id(clubId)}/events${queryString(query)}`,
    { signal },
  )
}

export function getStudentEventQuote(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<StudentEventQuote>(
    `/events/${id(eventId)}/eligibility/me`,
    { accessToken, signal },
  )
}

// EVENT MANAGEMENT

export function getManagedEvents(
  accessToken: string,
  clubId: string,
  query: ManagementEventQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventPage<ManagementEvent>>(
    `/clubs/${id(clubId)}/events/manage${queryString(query)}`,
    { accessToken, signal },
  )
}

export function getManagedEvent(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/manage`,
    { accessToken, signal },
  )
}

export function createEvent(
  accessToken: string,
  input: CreateEventInput,
) {
  return eventRequest<ManagementEvent>(
    '/events',
    {
      method: 'POST',
      accessToken,
      body: input,
    },
  )
}

export function saveEvent(
  accessToken: string,
  eventId: string,
  input: SaveEventInput,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}`,
    {
      method: 'PUT',
      accessToken,
      body: input,
    },
  )
}

export function deleteEvent(
  accessToken: string,
  eventId: string,
  expectedRevision: number,
) {
  return eventRequest<void>(
    `/events/${id(eventId)}${queryString({
      expectedRevision,
    })}`,
    {
      method: 'DELETE',
      accessToken,
    },
  )
}

export function submitEvent(
  accessToken: string,
  eventId: string,
  expectedRevision: number,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/submit`,
    {
      method: 'PATCH',
      accessToken,
      body: { expectedRevision },
    },
  )
}

// COLLABORATION

export function inviteEventClub(
  accessToken: string,
  eventId: string,
  clubId: string,
  expectedRevision: number,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/clubs`,
    {
      method: 'POST',
      accessToken,
      body: {
        clubId,
        expectedRevision,
      },
    },
  )
}

export function removeEventClub(
  accessToken: string,
  eventId: string,
  clubId: string,
  expectedRevision: number,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/clubs/${id(clubId)}${queryString({
      expectedRevision,
    })}`,
    {
      method: 'DELETE',
      accessToken,
    },
  )
}

export function getEventInvitations(
  accessToken: string,
  clubId: string,
  query: EventInvitationQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventPage<EventInvitation>>(
    `/clubs/${id(clubId)}/event-invitations${queryString(query)}`,
    { accessToken, signal },
  )
}

export function acceptEventInvitation(
  accessToken: string,
  eventId: string,
  clubId: string,
  expectedRevision: number,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/clubs/${id(clubId)}/accept`,
    {
      method: 'PATCH',
      accessToken,
      body: { expectedRevision },
    },
  )
}

export function declineEventInvitation(
  accessToken: string,
  eventId: string,
  clubId: string,
  expectedRevision: number,
  note?: string,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/clubs/${id(clubId)}/decline`,
    {
      method: 'PATCH',
      accessToken,
      body: {
        expectedRevision,
        note,
      },
    },
  )
}
// STAFF APPROVAL QUEUE

export function getPendingEventApprovals(
  accessToken: string,
  query: StaffApprovalQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventPage<PendingEventApproval>>(
    `/approvals/pending${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function getStaffApprovalDecisions(
  accessToken: string,
  query: StaffApprovalHistoryQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventPage<StaffApprovalDecision>>(
    `/approvals/history${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function approveEvent(
  accessToken: string,
  eventId: string,
  input: ApproveEventInput,
) {
  return eventRequest<unknown>(
    `/events/${id(eventId)}/approve`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
    },
  )
}

export function rejectEvent(
  accessToken: string,
  eventId: string,
  input: RejectEventInput,
) {
  return eventRequest<unknown>(
    `/events/${id(eventId)}/reject`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
    },
  )
}
// APPROVAL HISTORY

export function getEventApprovalHistory(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventApprovalHistory>(
    `/events/${id(eventId)}/approvals`,
    { accessToken, signal },
  )
}

// PUBLISHED MEETING LINK

export function updateEventMeetingLink(
  accessToken: string,
  eventId: string,
  input: UpdateMeetingLinkInput,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/meeting-link`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
    },
  )
}

// COVER IMAGE

export function uploadEventImage(
  accessToken: string,
  clubId: string,
  file: File,
  signal?: AbortSignal,
) {
  const body = new FormData()

  body.append('file', file)

  return eventRequest<{ url: string }>(
    `/clubs/${id(clubId)}/event-images/upload`,
    {
      method: 'POST',
      accessToken,
      body,
      signal,
    },
  )
}