import { useEffect, useRef, useState } from 'react'
import { EventApiError, getPublicEvent } from '../api/events'
import { useRequestState } from '../hooks/useRequestState'
import { toFeedEvent } from '../utils/toFeedEvent'
import type { EventFeedData } from './EventFeed'
import {
  eventCategoryTone,
  eventEligibilityLabel,
  eventCapacityLabel,
} from '../utils/eventPresentation'

import { CalendarDays, Clock, MapPin, Users, X } from 'lucide-react'

import EventRegistrationPanel
  from './EventRegistrationPanel'

import {
  usePublicEventAvailability,
} from '../hooks/usePublicEventAvailability'

import {
  useStudentEventQuote,
} from '../hooks/useStudentEventQuote'

import {
  eventOrganizers,
} from '../utils/eventPresentation'
type Props = {
  event: EventFeedData | null
  isPast: boolean
  isSignedIn: boolean
  onSignIn: () => void
  onClose: () => void
    accessToken?: string | null
  onClubClick?: (clubId: string) => void
  onRegistrationChanged?: () => void
}

function prettyDate(value?: string | null) {
  if (!value) return 'To be announced'
  const isoDate = value.slice(0, 10)
  const date = new Date(`${isoDate}T12:00:00Z`)
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export default function EventModal({
  event: selected,
  isPast,
  isSignedIn,
  onSignIn,
  onClose,
  accessToken = null,
 onClubClick,
onRegistrationChanged,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)

  const eventId = selected?.publicEvent?.id
  const [retry, setRetry] = useState(0)
  const { data, error, succeed, fail } = useRequestState<EventFeedData>(
    JSON.stringify([eventId, retry]),
  )

  useEffect(() => {
    if (!eventId) return
    const controller = new AbortController()
    const { signal } = controller

    void getPublicEvent(eventId, signal).then(result => {
      if (signal.aborted) return
      if (result.id !== eventId) {
        fail('This event is unavailable.')
        return
      }
      succeed(toFeedEvent(result))
    }).catch(cause => {
      if (signal.aborted) return
      fail(cause instanceof EventApiError && [403, 404, 410].includes(cause.status)
        ? 'This event is no longer available.'
        : 'Unable to load event details.')
    })

    return () => controller.abort()
  }, [eventId, succeed, fail])

  const event = data ?? selected
  const publicEvent = event?.publicEvent

const {
  quote,
  loading: quoteLoading,
  error: quoteError,
  refresh: refreshQuote,
} = useStudentEventQuote(
  accessToken,
  publicEvent?.id ?? null,
  0,
  !isPast,
)

const {
  availability: liveAvailability,
  loading: availabilityLoading,
  error: availabilityError,
  refresh: refreshAvailability,
} = usePublicEventAvailability(
  publicEvent && !isPast
    ? publicEvent.id
    : null,
)

function refreshRegistration() {
  refreshQuote()

  refreshAvailability()
}

function refreshAfterRegistration() {
  refreshRegistration()

  onRegistrationChanged?.()
}

  useEffect(() => {
    if (!selected) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [selected, onClose])

  if (!event) return null

const capacity =
  liveAvailability
    ? liveAvailability.capacity
    : event.capacity

const seatsLeft =
  liveAvailability
    ? liveAvailability.remainingSeats
    : event.seatsLeft

const hasCapacity =
  capacity != null && capacity > 0

const registrationRequired =
  publicEvent?.registrationOpen ??
  event.registrationOpen ??
  false

const deadline =
  liveAvailability
    ? liveAvailability.cutoffAt
    : publicEvent?.registrationDeadlineAt ??
      null

const deadlineLabel = deadline
  ? new Intl.DateTimeFormat(
      'en-GB',
      {
        timeZone: 'Asia/Hebron',

        dateStyle: 'medium',

        timeStyle: 'short',
      },
    ).format(new Date(deadline))
  : event.registrationDeadline
    ? prettyDate(event.registrationDeadline)
    : null

const availability = isPast
  ? 'Registration closed'
  : availabilityLoading
    ? 'Checking availability…'
    : availabilityError
      ? 'Availability unavailable'
      : publicEvent
        ? eventCapacityLabel({
            ...publicEvent,
            ...(liveAvailability ?? {}),
          })
        : !registrationRequired
          ? 'No registration required'
          : hasCapacity
            ? `${capacity} seats`
            : 'Capacity unavailable'

const occupancy =
  hasCapacity && seatsLeft != null
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((capacity - seatsLeft) /
              capacity) * 100,
          ),
        ),
      )
    : 0

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="event-modal-title" className="anim-pop relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-card p-6 text-ink shadow-2xl sm:rounded-3xl sm:p-8">
       <button
  ref={closeRef}
  type="button"
  onClick={onClose}
  aria-label="Close event details"
  className="absolute right-4 top-4 z-10 grid size-9 place-items-center rounded-full bg-paper-2 hover:bg-ink hover:text-paper"
>
  <X size={16} />
</button>

      {eventId && !data ? (
        <div className="py-6">
          <h2 id="event-modal-title" className="font-display text-3xl">Event details</h2>
          <p role={error ? 'alert' : 'status'} className="mt-3 text-sm text-ink-2">
            {error || 'Loading event details…'}
          </p>
          {error && (
            <button type="button" className="mt-4 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper" onClick={() => setRetry(n => n + 1)}>
              Retry
            </button>
          )}
        </div>
      ) : (<>
        {event.imageUrl ? <img src={event.imageUrl} alt="" className="-mx-6 -mt-6 mb-6 h-52 w-[calc(100%+3rem)] max-w-none rounded-t-3xl object-cover sm:-mx-8 sm:-mt-8 sm:w-[calc(100%+4rem)]" /> : <div aria-hidden="true" className="-mx-6 -mt-6 mb-6 grid h-52 place-items-center rounded-t-3xl bg-lilac font-display text-7xl italic sm:-mx-8 sm:-mt-8">CH</div>}
        <div className="flex flex-wrap gap-2"><span
  className={`rounded-full px-3 py-1 text-xs font-semibold ${eventCategoryTone(event.type)}`}
>
  {event.type}
</span><span className="rounded-full bg-paper-2 px-3 py-1 text-xs font-semibold">{event.organizerName}</span></div>
        <h2 id="event-modal-title" className="mt-3 font-display text-4xl leading-tight">{event.title}</h2>
        <p className="mt-3 whitespace-pre-line text-ink-2">{event.description || 'Event details will be announced.'}</p>
       <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
  {[
    [
      CalendarDays,
      `${prettyDate(event.date)}${
        event.endDate && event.endDate !== event.date
          ? ` – ${prettyDate(event.endDate)}`
          : ''
      }`,
      'Date',
    ],
    [
      Clock,
      event.startTime || 'To be announced',
      'Starts',
    ],
    [
      MapPin,
      event.location || 'To be announced',
      'Where',
    ],
    [
      Users,
      availability,
      hasCapacity
        ? `Capacity ${capacity}`
        : 'Availability',
    ],
  ].map(([Icon, v, k]) => {
    const I = Icon as typeof Clock;

    return (
      <div key={k as string} className="rounded-2xl bg-paper p-3">
        <I size={16} className="mb-2 text-rose" />
        <dd className="font-semibold leading-tight">
          {v as string}
        </dd>
        <dt className="text-xs text-ink-2">
          {k as string}
        </dt>
      </div>
    );
  })}
</dl>
        {deadlineLabel &&
  registrationRequired &&
  !isPast && (
   <p className="mt-4 text-xs text-ink-2">
  Registration closes {deadlineLabel}.
  Seats are held only by confirmed registrations.
</p>
  )}

{publicEvent && (
  <div className="mt-4 space-y-1 text-sm text-ink-2">
    <p>
      <span className="font-semibold text-ink">
        Open to:{' '}
      </span>

      {eventEligibilityLabel(publicEvent)}
    </p>

    <p>
      <span className="font-semibold text-ink">
        Certificate:{' '}
      </span>

      {publicEvent.issuesCertificate
        ? 'Yes'
        : 'No'}
    </p>
  </div>
)}
{hasCapacity &&
  registrationRequired &&
  !isPast &&
  !availabilityLoading &&
  !availabilityError &&
  seatsLeft != null && (
    <div className="mt-4">
      <div
        className="h-2 overflow-hidden rounded-full bg-ink/10"
        aria-label={
          seatsLeft == null
            ? 'Reservation statistics unavailable'
            : 'Registration capacity'
        }
      >
        <div
          className="h-full rounded-full bg-rose"
          style={{
            width: `${occupancy}%`,
          }}
        />
      </div>

      <p className="mt-1 text-right text-xs text-ink-2">
       {`${seatsLeft} of ${capacity} seats left`}
      </p>
    </div>
  )}

  {publicEvent ? (
  <EventRegistrationPanel
    event={publicEvent}

    availability={liveAvailability}

    availabilityLoading={availabilityLoading}

    availabilityError={availabilityError}

    quote={quote}

    quoteLoading={quoteLoading}

    quoteError={quoteError}

    accessToken={accessToken}

    isSignedIn={isSignedIn}

    isPast={isPast}

    onSignIn={() => {
      onClose()
      onSignIn()
    }}

    onRefresh={refreshAfterRegistration}
  />
) : (
  <div className="mt-6 border-t border-ink/10 pt-6">
    <p className="text-sm text-ink-2">
      {isPast
        ? 'Registration is closed for this event.'
        : 'Online registration is unavailable.'}
    </p>
  </div>
)}

<div className="mt-6 space-y-3 rounded-2xl bg-paper p-4">
  <p className="text-xs uppercase tracking-widest text-ink-2">
    Organised by
  </p>

  {publicEvent ? (
    eventOrganizers(publicEvent).map(club => (
      <div
        key={club.id}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <p className="min-w-0 flex-1 font-semibold">
          {club.name}
        </p>

        <button
          type="button"
          disabled={!onClubClick}
          onClick={() => {
            if (onClubClick) {
              onClose()
              onClubClick(club.id)
            }
          }}
          className="rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold text-ink hover:border-ink disabled:opacity-50"
        >
          View club
        </button>
      </div>
    ))
  ) : (
    <p className="font-semibold">
      {event.organizerName}
    </p>
  )}
</div>
        {isPast && event.sourceUrl && <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-sm font-semibold text-rose underline">Read official report ↗</a>}
      </>)}
      </section>
    </div>
  )
}
