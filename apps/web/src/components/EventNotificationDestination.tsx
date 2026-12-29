import {
  lazy,
  Suspense,
  useCallback,
} from 'react'

import {
  getMyEventRegistrations,
  getOwnEventRegistration,
  getEventPaymentHistory,
  getManagedEvent,
} from '../api/events'

import type { ManagementEvent } from '../api/events.types'
import type { EventTab } from '../utils/clubAdminNavigation'
import type {
  EventNotification,
} from '../api/eventParticipation.types'

import type {
  EventRegistration,
} from '../api/eventRegistrations.types'

import {
  isNotificationUuid,
  parseEventNotificationTarget,
} from '../utils/eventNotificationTarget'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import StudentEventRegistrationDetails
  from './StudentEventRegistrationDetails'

  import {
  InvitationDetails,
} from './StudentEventInvitations'

const ClubAdminEventDetail = lazy(
  () => import('../staff/ClubAdminEventDetail'),
)

const StaffEventDetail = lazy(
  () =>
    import('../staff/StaffEventDetail'),
)

const EventRevisionDecisionPanel = lazy(
  () => import('../staff/EventRevisionDecisionPanel'),
)

export type NotificationContext =
  | {
      mode: 'student'
    }
  | {
      mode: 'club-admin'
      clubId: string
      onEditEvent?: (event: ManagementEvent) => void
    }
  | {
      mode: 'staff'
      accountId: string
    }

type Props = {
  accessToken: string
  notification: EventNotification
  context: NotificationContext
  onClose: () => void
  onChanged: () => void
}

type Destination =
  | {
      kind: 'registration'
      registration: EventRegistration
      paymentOpen: boolean
      note?: string
    }
  | {
      kind: 'managed-event'
      eventId: string
    }
  | {
      kind: 'revision'
      eventId: string
      revisionId: string
    }
const invitationKinds = new Set([
  'INVITATION_ISSUED',
  'MEETING_LINK_AVAILABLE',
  'MEETING_LINK_UPDATED',
])

const financialKinds = new Set([
  'REGISTRATION_PAYMENT_REQUIRED',
  'CASH_PAYMENT_SELECTED',
  'CASH_PAYMENT_CONFIRMED',
  'CASH_PAYMENT_DEADLINE_CHANGED',
  'ONLINE_PAYMENT_PROCESSING',
  'ONLINE_PAYMENT_CONFIRMED',
  'ONLINE_PAYMENT_FAILED',
  'ONLINE_PAYMENT_TIMEOUT',
  'EVENT_PAYMENT_DUE_24_HOURS',
  'PAYMENT_DEADLINE_EXPIRED',
  'PAYMENT_PROCESSING_EXPIRED',
  'PAYMENT_CAPACITY_INVALIDATED',
  'PAYMENT_REFUND_REQUIRED',
  'WITHDRAWAL_APPROVED',
  'CASH_REFUND_DUE',
  'CASH_REFUND_COMPLETED',
  'ONLINE_REFUND_PROCESSING',
  'ONLINE_REFUND_FAILED',
  'ONLINE_REFUND_COMPLETED',
  'REFUND_RECONCILIATION_REQUIRED',
  'CANCELLATION_REFUND_REQUIRED',
])

/** Refunds open on the Money tab and cash payments on Registrations. */
function eventTab(notification: EventNotification): EventTab {
  const target = parseEventNotificationTarget(notification.targetReference)
  if (
    target?.kind === 'event-withdrawal' ||
    target?.kind === 'event-refund' ||
    /WITHDRAWAL|REFUND/.test(notification.kind)
  ) return 'money'
  return /PAYMENT|REGISTRATION/.test(notification.kind) ? 'registrations' : 'summary'
}

async function resolveDestination(
  accessToken: string,
  notification: EventNotification,
  context: NotificationContext,
  signal: AbortSignal,
): Promise<Destination> {
  const target =
    parseEventNotificationTarget(
      notification.targetReference,
    )

  const eventId =
    notification.eventId

  if (
    !target ||
    !isNotificationUuid(eventId)
  ) {
    throw new Error(
      'This notification has no supported destination.',
    )
  }

  if (
    target.kind === 'event' &&
    target.id !== eventId
  ) {
    throw new Error(
      'The notification target does not match its event.',
    )
  }

  if (context.mode !== 'student') {
    if (target.kind === 'event-revision') {
      return {
        kind: 'revision',
        eventId,
        revisionId: target.id,
      }
    }

    const event = await getManagedEvent(
      accessToken,
      eventId,
      signal,
    )

    if (event.id !== eventId) {
      throw new Error(
        'Event information does not match the notification.',
      )
    }

    if (context.mode === 'club-admin') {
      const belongsToClub =
        event.clubId === context.clubId ||
        event.collaborators.some(
          item => item.clubId === context.clubId,
        )

      if (
        !belongsToClub ||
        (
          event.managementRole !== 'ORGANIZER' &&
          event.managementRole !== 'COLLABORATOR'
        )
      ) {
        throw new Error(
          'This event is not available within your current club assignment. Personal notifications can be opened from the student dashboard.',
        )
      }
    } else if (
      (
        event.managementRole !== 'SUPERVISOR' &&
        event.managementRole !== 'DEANSHIP'
      ) ||
      (
        event.status !== 'PUBLISHED' &&
        event.status !== 'CANCELLED'
      )
    ) {
      throw new Error(
        'This event is unavailable for staff management.',
      )
    }

    return {
      kind: 'managed-event',
      eventId,
    }
  }

  const paymentOpen =
    target.kind === 'event-refund' ||
    financialKinds.has(notification.kind)

  if (target.kind === 'event-registration') {
    const registration =
      await getOwnEventRegistration(
        accessToken,
        target.id,
        signal,
      )

    if (
      registration.id !== target.id ||
      registration.eventId !== eventId
    ) {
      throw new Error(
        'Registration information does not match the notification.',
      )
    }

    return {
      kind: 'registration',
      registration,
      paymentOpen,
    }
  }

  const registrations =
    await getMyEventRegistrations(
      accessToken,
      { period: 'all' },
      signal,
    )

  const candidates =
    registrations.filter(
      registration =>
        registration.eventId === eventId,
    )

  if (candidates.length === 0) {
    throw new Error(
      'No accessible registration exists for this event.',
    )
  }

  if (target.kind === 'event-refund') {
    for (const candidate of candidates) {
      const history =
        await getEventPaymentHistory(
          accessToken,
          candidate.id,
          signal,
        )

      if (
        history.registrationId === candidate.id &&
        history.payments.some(
          payment =>
            payment.refund?.id === target.id,
        )
      ) {
        return {
          kind: 'registration',
          registration: candidate,
          paymentOpen: true,
        }
      }
    }

    throw new Error(
      'The referenced refund is unavailable.',
    )
  }

  if (target.kind === 'event-withdrawal') {
    const exact =
      candidates.find(
        registration =>
          registration.withdrawalSummary?.id === target.id,
      )

    if (exact) {
      return {
        kind: 'registration',
        registration: exact,
        paymentOpen,
      }
    }

    if (candidates.length === 1) {
      return {
        kind: 'registration',
        registration: candidates[0],
        paymentOpen,
        note:
          'This notification refers to a previous withdrawal. The current registration and its available history are shown below.',
      }
    }

    throw new Error(
      'The referenced withdrawal is unavailable.',
    )
  }

  if (candidates.length !== 1) {
    throw new Error(
      'The associated registration could not be identified uniquely.',
    )
  }

  return {
    kind: 'registration',
    registration: candidates[0],
    paymentOpen,
  }
}

export default function EventNotificationDestination({
  accessToken,
  notification,
  context,
  onClose,
  onChanged,
}: Props) {
  const mode = context.mode

  const clubId =
    context.mode === 'club-admin'
      ? context.clubId
      : undefined

  const accountId =
    context.mode === 'staff'
      ? context.accountId
      : undefined

  const load = useCallback(
    (signal: AbortSignal) => {
      const currentContext: NotificationContext =
        mode === 'club-admin' && clubId
          ? { mode, clubId }
          : mode === 'staff' && accountId
            ? { mode, accountId }
            : { mode: 'student' }

      return resolveDestination(
        accessToken,
        notification,
        currentContext,
        signal,
      )
    },
    [
      accessToken,
      notification,
      mode,
      clubId,
      accountId,
    ],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      notification.id,
      mode,
      clubId,
      accountId,
    ]),
    load,
    {
      pollIntervalMs: 30_000,
    },
  )

  // The club admin event page brings its own heading and back button.
  if (context.mode === 'club-admin' && data?.kind === 'managed-event' && !error) {
    return (
      <section aria-label="Notification details">
        <Suspense fallback={<p role="status" className="p-4 text-ink-2">Loading details...</p>}>
          <ClubAdminEventDetail
            key={`admin:${data.eventId}`}
            accessToken={accessToken}
            eventId={data.eventId}
            clubId={context.clubId}
            backLabel="Notifications"
            initialTab={eventTab(notification)}
            onBack={onClose}
            onEdit={context.onEditEvent}
          />
        </Suspense>
      </section>
    )
  }

  return (
    <section
      aria-label="Notification details"
      className="mb-6 min-w-0 space-y-4 rounded-3xl border border-ink/15 bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs uppercase tracking-wide text-rose">
            Notification details
          </p>

          <h2 className="mt-2 break-words font-display text-3xl">
            {notification.title}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold"
        >
          Back to notifications
        </button>
      </div>

      <div className="rounded-xl bg-paper p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">
          Original notification
        </p>

        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
          {notification.body}
        </p>

        <p className="mt-3 border-t border-ink/10 pt-3 text-xs text-ink-2">
          This notification records an earlier event update.
          The details below reflect the current available status,
          which may have changed since this notification was sent.
        </p>
      </div>

      {loading && (
        <p role="status" className="text-sm">
          Checking current access...
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-soft p-4 text-sm"
        >
          <p>{error}</p>

          <button
            type="button"
            onClick={refresh}
            className="mt-3 font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <Suspense
          fallback={
            <p role="status" className="p-4 text-sm text-ink-2">
              Loading details...
            </p>
          }
        >
          {data.kind === 'registration' && (
            <>
              <div>
                <h3 className="font-display text-3xl">
                  {data.registration.event.title}
                </h3>

                <p className="mt-1 text-sm text-ink-2">
                  {data.registration.event.club.name}
                </p>
              </div>

              {data.note && (
                <p className="rounded-xl bg-butter/40 p-3 text-sm">
                  {data.note}
                </p>
              )}

              {invitationKinds.has(notification.kind) &&
data.registration.status === 'CONFIRMED' &&
!data.paymentOpen ? (
  <InvitationDetails
    key={JSON.stringify([
      accessToken,
      data.registration.id,
      data.registration.generation,
    ])}
    accessToken={accessToken}
    registrationId={data.registration.id}
    generation={data.registration.generation}
    onClose={onClose}
  />
) : (
  <StudentEventRegistrationDetails
    key={JSON.stringify([
      accessToken,
      data.registration.id,
      data.registration.generation,
    ])}
    accessToken={accessToken}
    registrationId={data.registration.id}
    initialPaymentOpen={data.paymentOpen}
    onChanged={onChanged}
  />
)}
            </>
          )}


          {data.kind === 'managed-event' &&
            context.mode === 'staff' && (
              <StaffEventDetail
                key={`staff:${data.eventId}`}
                accessToken={accessToken}
                eventId={data.eventId}
                onChanged={onChanged}
              />
            )}

          {data.kind === 'revision' && (
            <EventRevisionDecisionPanel
              key={`revision:${data.revisionId}`}
              accessToken={accessToken}
              eventId={data.eventId}
              revisionId={data.revisionId}
              accountId={accountId}
              clubId={clubId}
              onChanged={onChanged}
              onClose={onClose}
            />
          )}
        </Suspense>
      )}
    </section>
  )
}