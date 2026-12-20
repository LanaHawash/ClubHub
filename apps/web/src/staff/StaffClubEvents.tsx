import {
  useCallback,
  useState,
} from 'react'

import {
  getManagedEvents,
  getManagedEvent,
} from '../api/events'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  formatEventDate,
  formatEventTime,
} from '../utils/eventDates'

import {
  Btn,
  Panel,
  Chip,
  StatusChip,
} from './EventAdminUI'

import EventApprovalTracking from './EventApprovalTracking'
import EventMaterialRevisionPanel from './EventMaterialRevisionPanel'
import EventCancellationPanel from './EventCancellationPanel'
import EventRosterPanel from './EventRosterPanel'
import EventAttendancePanel from './EventAttendancePanel'
import EventCertificatesPanel from './EventCertificatesPanel'
import EventFinancialSummaryPanel from './EventFinancialSummaryPanel'
import EventExpensesPanel from './EventExpensesPanel'

type Props = {
  accessToken: string
  clubId: string
}

type Status =
  | 'PUBLISHED'
  | 'CANCELLED'

const PAGE_SIZE = 20

export function StaffEventDetail({
  accessToken,
  eventId,
  onBack,
}: {
  accessToken: string
  eventId: string
  onBack: () => void
}) {
  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const load = useCallback(
    async (signal: AbortSignal) => {
      const event = await getManagedEvent(
        accessToken,
        eventId,
        signal,
      )

      if (
        event.id !== eventId ||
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

      return event
    },
    [accessToken, eventId],
  )

  const {
    data: event,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      eventId,
    ]),
    load,
  )

  function onChanged() {
    setRefreshVersion(n => n + 1)
    refresh()
  }

  return (
    <div className="space-y-5">
      <Btn
        v="ghost"
        size="sm"
        onClick={onBack}
      >
        ← All club events
      </Btn>

      {loading && (
        <p role="status" className="text-sm">
          Loading event…
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-soft p-4"
        >
          <p>{error}</p>

          <Btn
            className="mt-3"
            size="sm"
            v="ghost"
            onClick={refresh}
          >
            Retry
          </Btn>
        </div>
      )}

      {event && !error && (
        <>
          <Panel>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={event.status} />

              <Chip className="bg-paper-2">
                Revision {event.revision}
              </Chip>

              {event.registrationFrozenAt && (
                <Chip className="bg-butter">
                  Registration frozen
                </Chip>
              )}
            </div>

            <h2 className="mt-4 font-display text-4xl">
              {event.title}
            </h2>

            <p className="mt-2 text-sm text-ink-2">
              Organized by {event.club.name}
            </p>

            <p className="mt-3 font-semibold">
              {formatEventDate(event)}
              {' · '}
              {formatEventTime(event)}
            </p>

            <p className="mt-3 text-sm text-ink-2">
              {event.description}
            </p>

            <dl className="mt-5 grid gap-4 rounded-2xl bg-paper p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-2">
                  Location / platform
                </dt>

                <dd className="font-semibold">
                  {event.location ?? 'Not specified'}
                </dd>
              </div>

              <div>
                <dt className="text-ink-2">
                  Capacity
                </dt>

                <dd className="font-semibold">
                  {!event.registrationOpen
                    ? 'Not applicable'
                    : event.capacity ?? 'Unlimited'}
                </dd>
              </div>
            </dl>
          </Panel>

          <EventApprovalTracking accessToken={accessToken} event={event} />

          <EventMaterialRevisionPanel
            key={event.id}
            accessToken={accessToken}
            event={event}
            onChanged={onChanged}
          />

         <EventCancellationPanel
  key={`cancellation:${event.id}`}
  accessToken={accessToken}
  eventId={event.id}
  onChanged={onChanged}
/>

<EventRosterPanel
  key={`roster:${event.id}`}
  accessToken={accessToken}
  eventId={event.id}
  refreshVersion={refreshVersion}
/>

{event.status === 'PUBLISHED' &&
  event.registrationOpen &&
  event.issuesCertificate &&
  !event.legacyHistorical &&
  (
    event.deliveryMode === 'IN_PERSON' ||
    event.deliveryMode === 'ONLINE'
  ) && (
    <EventAttendancePanel
      key={`attendance:${event.id}`}
      accessToken={accessToken}
      eventId={event.id}
    />
  )}
{event.status === 'PUBLISHED' &&
  !event.cancelledAt &&
  !event.legacyHistorical &&
  event.registrationOpen &&
  event.issuesCertificate && (
    <EventCertificatesPanel
      key={`certificates:${event.id}`}
      accessToken={accessToken}
      eventId={event.id}
    />
  )}
<EventFinancialSummaryPanel
  key={`finances:${event.id}`}
  accessToken={accessToken}
  eventId={event.id}
  refreshVersion={refreshVersion}
/>

<EventExpensesPanel
  key={`${accessToken}:${event.id}`}
  accessToken={accessToken}
  event={event}
/>
        </>
      )}
    </div>
  )
}

export default function StaffClubEvents({
  accessToken,
  clubId,
}: Props) {
  const [status, setStatus] =
    useState<Status>('PUBLISHED')

  const [page, setPage] = useState(1)

  const [selectedEventId, setSelectedEventId] =
    useState<string | null>(null)

  const load = useCallback(
    (signal: AbortSignal) =>
      getManagedEvents(
        accessToken,
        clubId,
        {
          page,
          limit: PAGE_SIZE,
          status,
        },
        signal,
      ),
    [accessToken, clubId, page, status],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      clubId,
      page,
      status,
    ]),
    load,
  )

  const maxPage = Math.max(
    1,
    Math.ceil(
      (data?.total ?? 0) / PAGE_SIZE,
    ),
  )

  if (selectedEventId) {
    return (
      <StaffEventDetail
        key={JSON.stringify([
          accessToken,
          selectedEventId,
        ])}
        accessToken={accessToken}
        eventId={selectedEventId}
        onBack={() => {
          setSelectedEventId(null)
          refresh()
        }}
      />
    )
  }

  return (
    <Panel
      title="Club events"
      action={
        <Btn
          v="ghost"
          size="sm"
          disabled={loading}
          onClick={refresh}
        >
          Refresh
        </Btn>
      }
    >
      <p className="text-sm text-ink-2">
        View approved events, registration rosters
        and cancellation workflows.
      </p>

      <div className="my-5 flex flex-wrap gap-2">
        {(
          [
            ['PUBLISHED', 'Published'],
            ['CANCELLED', 'Cancelled'],
          ] as const
        ).map(([value, label]) => (
          <Btn
            key={value}
            size="sm"
            v={status === value ? 'ink' : 'ghost'}
            aria-pressed={status === value}
            onClick={() => {
              setStatus(value)
              setPage(1)
            }}
          >
            {label}
          </Btn>
        ))}
      </div>

      {loading && (
        <p role="status" className="text-sm">
          Loading events…
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-soft p-4 text-sm"
        >
          {error}
        </p>
      )}

      {!loading &&
        !error &&
        data?.items.length === 0 && (
          <p className="text-sm text-ink-2">
            No {status.toLowerCase()} events found.
          </p>
        )}

      {!error && (
        <div className="space-y-3">
          {data?.items.map(event => (
            <article
              key={event.id}
              className="rounded-2xl border border-ink/10 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {event.title}
                </h3>

                <StatusChip status={event.status} />
              </div>

              <p className="mt-2 text-sm text-ink-2">
                {formatEventDate(event)}
                {' · '}
                {formatEventTime(event)}
              </p>

              <p className="mt-2 text-sm">
                Confirmed attendees:{' '}
                {event.confirmedAttendeeCount ?? '—'}
              </p>

              <Btn
                size="sm"
                v="ghost"
                className="mt-3"
                onClick={() =>
                  setSelectedEventId(event.id)
                }
              >
                View event
              </Btn>
            </article>
          ))}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          Page {page} of {maxPage}
        </p>

        <div className="flex gap-2">
          <Btn
            size="sm"
            v="ghost"
            disabled={loading || page <= 1}
            onClick={() =>
              setPage(n => Math.max(1, n - 1))
            }
          >
            Previous
          </Btn>

          <Btn
            size="sm"
            v="ghost"
            disabled={loading || page >= maxPage}
            onClick={() =>
              setPage(n => n + 1)
            }
          >
            Next
          </Btn>
        </div>
      </div>
    </Panel>
  )
}
