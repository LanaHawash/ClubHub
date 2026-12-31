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
} from './events.types.ts'
import type {
  PendingEventApproval,
  StaffApprovalDecision,
  StaffApprovalQuery,
  StaffApprovalHistoryQuery,
  ApproveEventInput,
  RejectEventInput,
} from './eventApprovals.types.ts'

import type {
  EventRegistration,
  EventRegistrationQuery,
  PublicEventAvailability,
} from './eventRegistrations.types.ts'

import type {
  CancelRegistrationResponse,
  EventWithdrawalRequest,
  MaterialChangeWithdrawalResponse,
  EventWithdrawalQuery,
  EventWithdrawalList,
  EventWithdrawalDecision,
  EventWithdrawalDecisionResponse,
} from './eventWithdrawals.types.ts'

import type {
  EventRosterQuery,
  EventRoster,
} from './eventRoster.types.ts'

import type {
  EventMaterialRevisionInput,
  EventRevisionRecord,
  EventRevisionQuery,
  EventRevisionList,
  ActiveEventRevision,
  EventRevisionDetails,
 EventRevisionCollaborationDecision,
  EventRevisionDecisionResponse,
  WithdrawEventRevisionResponse,
  UpdatePublishedEventMinorInput,
  PendingEventRevisionDecisionList,
} from './eventRevisions.types.ts'

import type {
  EventCashPaymentResponse,
  EventOnlinePaymentResponse,
  EventPaymentHistory,
  PendingEventCashPayments,
  ConfirmEventCashPaymentResponse,
  EventRefundQuery,
  EventRefundList,
  ConfirmEventCashRefundResponse,
  RetryEventOnlineRefundResponse,
} from './eventPayments.types.ts'

import type {
  EventCancellationQuery,
  EventCancellationList,
  CreateCancellationResponse,
  OrganizerCancellationDecision,
  OrganizerCancellationDecisionResponse,
  DeanshipCancellationDecision,
  DeanshipCancellationDecisionResponse,
  DirectEventCancellationResponse,
} from './eventCancellation.types.ts'

import type {
  ParticipantInvitationList,
  ParticipantInvitation,
  EventNotificationQuery,
  EventNotificationList,
  MarkEventNotificationReadResponse,
  NotificationScope,
} from './eventParticipation.types.ts'

import type {
  EventExpense,
  CreateEventExpenseInput,
  UpdateEventExpenseInput,
  EventFinancialSummary,
  EventExpenseList,
} from './eventFinances.types.ts'

import type {
  StudentEventActivityQuery,
  StudentEventActivityResponse,
} from './studentEventActivity.types.ts'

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

async function readEventApiError(
  response: Response,
): Promise<EventApiError> {
  const data = await response.json()
    .catch(() => null) as unknown

  const details =
    data !== null &&
    typeof data === 'object' &&
    !Array.isArray(data)
      ? data as Record<string, unknown>
      : {}

  const rawMessage = details.message

  const message =
    typeof rawMessage === 'string'
      ? rawMessage
      : Array.isArray(rawMessage)
        ? rawMessage
            .filter(
              (item): item is string =>
                typeof item === 'string',
            )
            .join(' ')
        : ''

  const code =
    typeof details.code === 'string'
      ? details.code
      : undefined

  return new EventApiError(
    message ||
      `Event request failed (${response.status}).`,

    response.status,

    code,

    details,
  )
}

export function getEventClubs(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<{
    organizer: ManagementEvent['club']
    collaborators: ManagementEvent['collaborators']
    revision: ManagementEvent['revision']
  }>(
    `/events/${id(eventId)}/clubs`,
    { accessToken, signal },
  )
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  accessToken?: string
  body?: unknown
  signal?: AbortSignal
  headers?: Record<string, string>
}

export async function eventRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers)

  if (options.accessToken) {
    headers.set(
      'Authorization',
      `Bearer ${options.accessToken}`,
    )
  }

  let body: string | FormData | undefined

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
  throw await readEventApiError(response)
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

export function getPublicEventAvailability(
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<PublicEventAvailability>(
    `/events/${id(eventId)}/availability`,
    {
      signal,
    },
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

// STUDENT EVENT REGISTRATIONS

export function registerForEvent(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventRegistration>(
    `/events/${id(eventId)}/registrations`,
    {
      method: 'POST',
      accessToken,
      body: {},
      signal,
    },
  )
}

export function getMyEventRegistrations(
  accessToken: string,
  query: EventRegistrationQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventRegistration[]>(
    `/students/me/registrations${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function getOwnEventRegistration(
  accessToken: string,
  registrationId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventRegistration>(
    `/event-registrations/${id(registrationId)}`,
    {
      accessToken,
      signal,
    },
  )
}


// STUDENT EVENT PAYMENTS

export function selectEventCashPayment(
  accessToken: string,
  registrationId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventCashPaymentResponse>(
    `/event-registrations/${id(registrationId)}/payments/cash`,
    {
      method: 'POST',
      accessToken,
      body: {},
      signal,
    },
  )
}

export function initiateEventOnlinePayment(
  accessToken: string,
  registrationId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventOnlinePaymentResponse>(
    `/event-registrations/${id(registrationId)}/payments/online`,
    {
      method: 'POST',
      accessToken,
      body: {},
      signal,
    },
  )
}

export function getEventPaymentHistory(
  accessToken: string,
  registrationId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventPaymentHistory>(
    `/event-registrations/${id(registrationId)}/payments`,
    {
      accessToken,
      signal,
    },
  )
}

// ADMINISTRATOR EVENT PAYMENTS

export function getPendingEventCashPayments(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<PendingEventCashPayments>(
    `/events/${id(eventId)}/payments/cash`,
    {
      accessToken,
      signal,
    },
  )
}

export function confirmEventCashPayment(
  accessToken: string,
  eventId: string,
  paymentId: string,
  cashReceived: true,
) {
  return eventRequest<ConfirmEventCashPaymentResponse>(
    `/events/${id(eventId)}/payments/${id(paymentId)}/confirm-cash`,
    {
      method: 'POST',
      accessToken,
      body: {
        cashReceived,
      },
    },
  )
}

// EVENT REFUNDS

export function getEventRefunds(
  accessToken: string,
  eventId: string,
  query: EventRefundQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventRefundList>(
    `/events/${id(eventId)}/refunds${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function confirmEventCashRefund(
  accessToken: string,
  eventId: string,
  refundId: string,
  confirmed: true,
) {
  return eventRequest<ConfirmEventCashRefundResponse>(
    `/events/${id(eventId)}/refunds/${id(refundId)}/confirm-cash`,
    {
      method: 'POST',
      accessToken,
      body: {
        confirmed,
      },
    },
  )
}

export function retryEventOnlineRefund(
  accessToken: string,
  eventId: string,
  refundId: string,
) {
  return eventRequest<RetryEventOnlineRefundResponse>(
    `/events/${id(eventId)}/refunds/${id(refundId)}/retry-online`,
    {
      method: 'POST',
      accessToken,
      body: {},
    },
  )
}

// EVENT CANCELLATION

export function getEventCancellationRequests(
  accessToken: string,
  eventId: string,
  query: EventCancellationQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventCancellationList>(
    `/events/${id(eventId)}/cancellation-requests${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function requestEventCancellation(
  accessToken: string,
  eventId: string,
  reason: string,
) {
  return eventRequest<CreateCancellationResponse>(
    `/events/${id(eventId)}/cancellation-requests`,
    {
      method: 'POST',
      accessToken,
      body: { reason },
    },
  )
}

export function decideCancellationRecommendation(
  accessToken: string,
  eventId: string,
  requestId: string,
  decision: OrganizerCancellationDecision,
  note?: string,
) {
  return eventRequest<OrganizerCancellationDecisionResponse>(
    `/events/${id(eventId)}/cancellation-requests/${id(requestId)}/organizer-decision`,
    {
      method: 'PATCH',
      accessToken,
      body: { decision, note },
    },
  )
}

export function decideEventCancellation(
  accessToken: string,
  eventId: string,
  requestId: string,
  decision: DeanshipCancellationDecision,
  note?: string,
) {
  return eventRequest<DeanshipCancellationDecisionResponse>(
    `/events/${id(eventId)}/cancellation-requests/${id(requestId)}/deanship-decision`,
    {
      method: 'PATCH',
      accessToken,
      body: { decision, note },
    },
  )
}

export function cancelEventDirectly(
  accessToken: string,
  eventId: string,
  reason: string,
) {
  return eventRequest<DirectEventCancellationResponse>(
    `/events/${id(eventId)}/cancel`,
    {
      method: 'POST',
      accessToken,
      body: { reason },
    },
  )
}

// PARTICIPANT INVITATIONS

export function getMyEventInvitations(
  accessToken: string,
  signal?: AbortSignal,
) {
  return eventRequest<ParticipantInvitationList>(
    '/students/me/event-invitations',
    {
      accessToken,
      signal,
    },
  )
}

export function getOwnEventInvitation(
  accessToken: string,
  registrationId: string,
  signal?: AbortSignal,
) {
  return eventRequest<ParticipantInvitation>(
    `/event-registrations/${id(registrationId)}/invitation`,
    {
      accessToken,
      signal,
    },
  )
}

// EVENT NOTIFICATIONS

export function getMyEventNotifications(
  accessToken: string,
  query: EventNotificationQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventNotificationList>(
    `/event-notifications/me${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function getMyPersonalNotifications(
  accessToken: string,
  query: EventNotificationQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventNotificationList>(
    `/notifications/me${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function markEventNotificationRead(
  accessToken: string,
  notificationId: string,
  scope: NotificationScope = {},
) {
  return eventRequest<MarkEventNotificationReadResponse>(
    `/event-notifications/${id(notificationId)}/read${queryString(scope)}`,
    {
      method: 'PATCH',
      accessToken,
      body: {},
    },
  )
}

export function markPersonalNotificationRead(
  accessToken: string,
  notificationId: string,
  scope: NotificationScope = {},
) {
  return eventRequest<MarkEventNotificationReadResponse>(
    `/notifications/${id(notificationId)}/read${queryString(scope)}`,
    {
      method: 'PATCH',
      accessToken,
      body: {},
    },
  )
}

export function deleteEventNotification(
  accessToken: string,
  notificationId: string,
  scope: NotificationScope = {},
) {
  return eventRequest<{
    id: string
    deleted: boolean
  }>(
    `/notifications/${id(notificationId)}${queryString(scope)}`,
    {
      method: 'DELETE',
      accessToken,
    },
  )
}
// EVENT EXPENSES
function expenseSnapshotHeaders(
  snapshot: string,
): Record<string, string> {
  if (!/^[a-f0-9]{64}$/.test(snapshot)) {
    throw new Error(
      'A valid expense snapshot is required. Refresh the expense list.',
    )
  }

  return {
    'x-expense-snapshot': snapshot,
  }
}

export function createEventExpense(
  accessToken: string,
  eventId: string,
  input: CreateEventExpenseInput,
  expectedSnapshot: string,
) {
  return eventRequest<EventExpense>(
    `/events/${id(eventId)}/expenses`,
    {
      method: 'POST',
      accessToken,
      headers: expenseSnapshotHeaders(
        expectedSnapshot,
      ),
      body: input,
    },
  )
}

export function updateEventExpense(
  accessToken: string,
  eventId: string,
  expenseId: string,
  input: UpdateEventExpenseInput,
  expectedSnapshot: string,
) {
  return eventRequest<EventExpense>(
    `/events/${id(eventId)}/expenses/${id(expenseId)}`,
    {
      method: 'PATCH',
      accessToken,
      headers: expenseSnapshotHeaders(
        expectedSnapshot,
      ),
      body: input,
    },
  )
}

export function removeEventExpense(
  accessToken: string,
  eventId: string,
  expenseId: string,
  expectedSnapshot: string,
) {
  return eventRequest<EventExpense>(
    `/events/${id(eventId)}/expenses/${id(expenseId)}`,
    {
      method: 'DELETE',
      accessToken,
      headers: expenseSnapshotHeaders(
        expectedSnapshot,
      ),
    },
  )
}

// REGISTRATION CANCELLATION AND WITHDRAWALS

export function cancelEventRegistration(
  accessToken: string,
  registrationId: string,
) {
  return eventRequest<CancelRegistrationResponse>(
    `/event-registrations/${id(registrationId)}/cancel`,
    {
      method: 'POST',
      accessToken,
      body: {},
    },
  )
}

export function requestEventWithdrawal(
  accessToken: string,
  registrationId: string,
  reason?: string,
) {
  return eventRequest<EventWithdrawalRequest>(
    `/event-registrations/${id(registrationId)}/withdrawals`,
    {
      method: 'POST',
      accessToken,
      body: { reason },
    },
  )
}

export function requestMaterialChangeWithdrawal(
  accessToken: string,
  registrationId: string,
  reason?: string,
) {
  return eventRequest<MaterialChangeWithdrawalResponse>(
    `/event-registrations/${id(registrationId)}/material-change-withdrawal`,
    {
      method: 'POST',
      accessToken,
      body: { reason },
    },
  )
}

export function getEventWithdrawals(
  accessToken: string,
  eventId: string,
  query: EventWithdrawalQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventWithdrawalList>(
    `/events/${id(eventId)}/withdrawals${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function decideEventWithdrawal(
  accessToken: string,
  eventId: string,
  requestId: string,
  decision: EventWithdrawalDecision,
  note?: string,
) {
  return eventRequest<EventWithdrawalDecisionResponse>(
    `/events/${id(eventId)}/withdrawals/${id(requestId)}/decision`,
    {
      method: 'PATCH',
      accessToken,
      body: {
        decision,
        note,
      },
    },
  )
}


// EVENT REGISTRATION ROSTER

export function getEventRoster(
  accessToken: string,
  eventId: string,
  query: EventRosterQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventRoster>(
    `/events/${id(eventId)}/registrations${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export async function exportEventRoster(
  accessToken: string,
  eventId: string,
  query: EventRosterQuery = {},
  signal?: AbortSignal,
): Promise<Blob> {
  const filters = {
    status: query.status,
    participationType: query.participationType,
    search: query.search,
  }

  const response = await fetch(
    `/api/events/${id(eventId)}/registrations/export${queryString(filters)}`,
    {
      method: 'GET',

      headers: {
        Authorization: `Bearer ${accessToken}`,

        Accept: 'text/csv',
      },

      cache: 'no-store',

      signal,
    },
  )

 if (!response.ok) {
  throw await readEventApiError(response)
}

  const contentType =
    response.headers.get('content-type') ?? ''

  if (
    !contentType.toLowerCase().includes('text/csv')
  ) {
    throw new Error(
      'The server returned an invalid roster export.',
    )
  }

  return response.blob()
}

// MATERIAL EVENT REVISIONS

export function createEventRevision(
  accessToken: string,
  eventId: string,
  input: EventMaterialRevisionInput,
) {
  return eventRequest<EventRevisionRecord>(
    `/events/${id(eventId)}/revisions`,
    {
      method: 'POST',
      accessToken,
      body: input,
    },
  )
}

export function updateEventRevision(
  accessToken: string,
  eventId: string,
  revisionId: string,
  input: EventMaterialRevisionInput,
) {
  return eventRequest<EventRevisionRecord>(
    `/events/${id(eventId)}/revisions/${id(revisionId)}`,
    {
      method: 'PUT',
      accessToken,
      body: input,
    },
  )
}

export function getEventRevisions(
  accessToken: string,
  eventId: string,
  query: EventRevisionQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<EventRevisionList>(
    `/events/${id(eventId)}/revisions${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function getActiveEventRevision(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<ActiveEventRevision>(
    `/events/${id(eventId)}/revisions/active`,
    {
      accessToken,
      signal,
    },
  )
}

export function getEventRevision(
  accessToken: string,
  eventId: string,
  revisionId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventRevisionDetails>(
    `/events/${id(eventId)}/revisions/${id(revisionId)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function submitEventRevision(
  accessToken: string,
  eventId: string,
  revisionId: string,
) {
  return eventRequest<EventRevisionRecord>(
    `/events/${id(eventId)}/revisions/${id(revisionId)}/submit`,
    {
      method: 'PATCH',
      accessToken,
      body: {},
    },
  )
}

export function withdrawEventRevision(
  accessToken: string,
  eventId: string,
  revisionId: string,
) {
  return eventRequest<WithdrawEventRevisionResponse>(
    `/events/${id(eventId)}/revisions/${id(revisionId)}/withdraw`,
    {
      method: 'PATCH',
      accessToken,
      body: {},
    },
  )
}

// MATERIAL REVISION DECISIONS

export function getPendingEventRevisionDecisions(
  accessToken: string,
  query: EventRevisionQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<PendingEventRevisionDecisionList>(
    `/event-revisions/me/pending-decisions${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function decideEventRevisionCollaboration(
  accessToken: string,
  eventId: string,
  revisionId: string,
  clubId: string,
  decision: EventRevisionCollaborationDecision,
  note?: string,
) {
return eventRequest<EventRevisionRecord>(
  `/events/${id(eventId)}/revisions/${id(revisionId)}/clubs/${id(clubId)}/decision`,
    {
      method: 'PATCH',
      accessToken,
      body: {
        decision,
        note,
      },
    },
  )
}

export function approveEventRevision(
  accessToken: string,
  eventId: string,
  revisionId: string,
  note?: string,
) {
 return eventRequest<EventRevisionDecisionResponse>(
  `/events/${id(eventId)}/revisions/${id(revisionId)}/approve`,
    {
      method: 'PATCH',
      accessToken,
      body: { note },
    },
  )
}

export function rejectEventRevision(
  accessToken: string,
  eventId: string,
  revisionId: string,
  note: string,
) {
 return eventRequest<EventRevisionDecisionResponse>(
  `/events/${id(eventId)}/revisions/${id(revisionId)}/reject`,
    {
      method: 'PATCH',
      accessToken,
      body: { note },
    },
  )
}

export function updatePublishedEventMinor(
  accessToken: string,
  eventId: string,
  input: UpdatePublishedEventMinorInput,
) {
  return eventRequest<ManagementEvent>(
    `/events/${id(eventId)}/minor`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
    },
  )
}

// EVENT FINANCIAL SUMMARIES

export function getEventFinances(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventFinancialSummary>(
    `/events/${id(eventId)}/finances`,
    {
      accessToken,
      signal,
    },
  )
}

export function getEventExpenses(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
) {
  return eventRequest<EventExpenseList>(
    `/events/${id(eventId)}/expenses`,
    {
      accessToken,
      signal,
    },
  )
}

export function fileEventExpenses(
  accessToken: string,
  eventId: string,
  expectedSnapshot: string,
) {
  return eventRequest<EventFinancialSummary>(
    `/events/${id(eventId)}/expenses/file`,
    {
      method: 'POST',
      accessToken,
      headers: expenseSnapshotHeaders(
        expectedSnapshot,
      ),
      body: {},
    },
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

// STUDENT EVENT ACTIVITY

export function getStudentEventActivity(
  accessToken: string,
  query: StudentEventActivityQuery = {},
  signal?: AbortSignal,
): Promise<StudentEventActivityResponse> {
  return eventRequest<StudentEventActivityResponse>(
    `/students/me/activity${queryString({
      page: query.page,
      limit: query.limit,
      category: query.category,
      from: query.from,
      to: query.to,
    })}`,
    {
      accessToken,
      signal,
    },
  )
}
