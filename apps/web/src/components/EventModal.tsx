import { useEffect, useRef } from 'react'
import type { EventFeedData } from './EventFeed'
import {
  eventCategoryTone,
  eventEligibilityLabel,
  eventCapacityLabel,
  eventFeeLabel,
  formatEventFee,
} from '../utils/eventPresentation'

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
}

function prettyDate(value?: string | null) {
  if (!value) return 'To be announced'
  const isoDate = value.slice(0, 10)
  const date = new Date(`${isoDate}T12:00:00Z`)
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export default function EventModal({
  event,
  isPast,
  isSignedIn,
  onSignIn,
  onClose,
  accessToken = null,
  onClubClick,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
const publicEvent = event?.publicEvent

const {
  quote,
  loading: quoteLoading,
  error: quoteError,
} = useStudentEventQuote(
  accessToken,
  publicEvent &&
    publicEvent.registrationOpen &&
    !isPast
      ? publicEvent.id
      : null,
)
  useEffect(() => {
    if (!event) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [event, onClose])

  if (!event) return null

const capacity = event.capacity
const seatsLeft = event.seatsLeft

const hasCapacity =
  capacity != null && capacity > 0

const registrationRequired =
  publicEvent?.registrationOpen ??
  event.registrationOpen ??
  false

const registrationState =
  publicEvent?.registrationState ??
  (
    isPast
      ? 'CLOSED'
      : !registrationRequired
        ? 'NOT_REQUIRED'
        : 'UNAVAILABLE'
  )

const effectiveRegistrationState =
  quote?.registrationState ??
  registrationState

const deadline =
  publicEvent?.registrationDeadlineAt ??
  null

const deadlineLabel = deadline
  ? new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hebron',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(deadline))
  : event.registrationDeadline
    ? prettyDate(event.registrationDeadline)
    : null

const availability = isPast
  ? 'Event ended'
  : publicEvent
    ? eventCapacityLabel(publicEvent)
    : !registrationRequired
      ? 'No registration required'
      : hasCapacity
        ? `${capacity} seats`
        : 'Capacity unavailable'

let fee = publicEvent
  ? eventFeeLabel(publicEvent)
  : event.isFree === true
    ? 'Free'
    : 'Price unavailable'

let feeHint = ''

if (
  publicEvent &&
  registrationRequired &&
  !isPast
) {
  if (accessToken) {
    if (quoteLoading) {
      fee = '—'
      feeHint = 'Checking your fee…'
    } else if (quoteError || !quote) {
      fee = '—'
      feeHint = 'Price unavailable'
    } else if (!quote.eligible) {
      fee = '—'
      feeHint = 'Not eligible'
    } else if (quote.amount !== null) {
      fee = formatEventFee(quote.amount)
    } else {
      fee = '—'
      feeHint = 'Price unavailable'
    }
  } else if (
    !publicEvent.isFree &&
    publicEvent.eligibility === 'ALL_STUDENTS' &&
    Number(publicEvent.memberFee) !==
      Number(publicEvent.nonMemberFee)
  ) {
    feeHint = 'Member / Non-member'
  }
}

const eligibilityReasons =
  quote?.reasons.map(reason => {
    switch (reason) {
      case 'ACADEMIC_RESTRICTION':
        return 'This event is restricted to specific faculties or majors.'

      case 'MEMBERSHIP_REQUIRED':
        return 'An active membership in a participating club is required.'

      case 'INACTIVE_ACCOUNT':
        return 'An active student account is required.'

      default:
        return 'You do not meet the eligibility requirements.'
    }
  }) ?? []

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
      <section role="dialog" aria-modal="true" aria-labelledby="event-modal-title" className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-card p-6 text-ink shadow-2xl sm:rounded-3xl sm:p-8">
        <button ref={closeRef} onClick={onClose} aria-label="Close event details" className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-paper-2 text-xl hover:bg-ink hover:text-paper">×</button>
        {event.imageUrl ? <img src={event.imageUrl} alt="" className="-mx-6 -mt-6 mb-6 h-52 w-[calc(100%+3rem)] max-w-none rounded-t-3xl object-cover sm:-mx-8 sm:-mt-8 sm:w-[calc(100%+4rem)]" /> : <div aria-hidden="true" className="-mx-6 -mt-6 mb-6 grid h-52 place-items-center rounded-t-3xl bg-lilac font-display text-7xl italic sm:-mx-8 sm:-mt-8">CH</div>}
        <div className="flex flex-wrap gap-2"><span
  className={`rounded-full px-3 py-1 text-xs font-semibold ${eventCategoryTone(event.type)}`}
>
  {event.type}
</span><span className="rounded-full bg-paper-2 px-3 py-1 text-xs font-semibold">{event.organizerName}</span></div>
        <h2 id="event-modal-title" className="mt-3 font-display text-4xl leading-tight">{event.title}</h2>
        <p className="mt-3 whitespace-pre-line text-ink-2">{event.description || 'Event details will be announced.'}</p>
        <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div className="rounded-2xl bg-paper p-3"><dt className="text-xs text-ink-2">Date</dt><dd className="mt-1 font-semibold">{prettyDate(event.date)}{event.endDate && event.endDate !== event.date ? ` – ${prettyDate(event.endDate)}` : ''}</dd></div>
          <div className="rounded-2xl bg-paper p-3"><dt className="text-xs text-ink-2">Starts</dt><dd className="mt-1 font-semibold">{event.startTime || 'To be announced'}</dd></div>
          <div className="rounded-2xl bg-paper p-3"><dt className="text-xs text-ink-2">Where</dt><dd className="mt-1 font-semibold">{event.location || 'To be announced'}</dd></div>
          <div className="rounded-2xl bg-paper p-3">
  <dt className="text-xs text-ink-2">
    Availability
  </dt>

  <dd className="mt-1 font-semibold">
    {availability}
  </dd>
</div>
        </dl>
        {deadlineLabel &&
  registrationRequired &&
  !isPast && (
    <p className="mt-4 text-sm text-ink-2">
      Registration closes {deadlineLabel}.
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
  !isPast && (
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
        {seatsLeft == null
          ? 'Live seat counts coming soon'
          : `${seatsLeft} of ${capacity} seats left`}
      </p>
    </div>
  )}
<div className="mt-6 border-t border-ink/10 pt-6">
  {isPast ? (
    <p className="text-sm text-ink-2">
      This event has ended. Registration is closed.
    </p>
  ) : !registrationRequired ? (
    <p className="text-sm text-ink-2">
      No registration required.
    </p>
  ) : (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-display text-3xl">
            {fee}
          </p>

          {feeHint && (
            <p className="text-sm text-ink-2">
              {feeHint}
            </p>
          )}

          {!isSignedIn &&
            effectiveRegistrationState === 'OPEN' && (
              <p className="mt-1 text-sm text-ink-2">
                Sign in with your university account
                to check your eligibility and fee.
              </p>
            )}
        </div>

        {effectiveRegistrationState === 'OPEN' && (
          !isSignedIn ? (
            <button
              type="button"
              onClick={() => {
                onClose()
                onSignIn()
              }}
              className="rounded-full bg-ink px-6 py-3 font-semibold text-paper hover:bg-plum-2"
            >
              Sign in to reserve your seat
            </button>
          ) : (
            <button
              type="button"
              disabled
              title="Event registration will be available in Sprint 9."
              className="cursor-not-allowed rounded-full bg-ink px-6 py-3 font-semibold text-paper opacity-50"
            >
              {quoteLoading
                ? 'Checking eligibility…'
                : quoteError
                  ? 'Eligibility unavailable'
                  : accessToken && quote && !quote.eligible
                    ? 'Not eligible'
                    : !accessToken
                      ? 'Student account required'
                      : !quote
                        ? 'Eligibility unavailable'
                        : 'Reserve my seat · Coming soon'}
            </button>
          )
        )}
      </div>

      {effectiveRegistrationState === 'CLOSED' && (
        <p className="mt-3 text-sm text-ink-2">
          Registration is closed.
        </p>
      )}

      {effectiveRegistrationState === 'UNAVAILABLE' && (
        <p className="mt-3 text-sm text-ink-2">
          Registration is unavailable.
        </p>
      )}

      {quoteError && (
        <p
          role="alert"
          className="mt-3 text-sm text-rose"
        >
          Unable to verify your eligibility.
          Reopen the event to try again.
        </p>
      )}

      {eligibilityReasons.length > 0 && (
        <div className="mt-4 rounded-xl bg-rose-soft/50 p-3">
          {eligibilityReasons.map(reason => (
            <p
              key={reason}
              className="text-sm text-ink-2"
            >
              {reason}
            </p>
          ))}
        </div>
      )}
    </>
  )}
</div>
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
      </section>
    </div>
  )
}
