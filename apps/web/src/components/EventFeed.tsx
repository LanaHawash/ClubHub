import EmptyScene from './EmptyScene'
import { useCallback, useState, type ReactNode } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { getMyEventRegistrations } from '../api/events'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { Chip } from './FigmaUI'
import {
  eventCategoryTone,
  eventFeeLabel,
  eventCapacityLabel,
  formatEventFee,
} from '../utils/eventPresentation'
import EventPrice from './EventPrice'
import type {
  PublicEvent,
} from '../api/events.types'
export type EventType =
  | 'Competition'
  | 'Performance'
  | 'Talk'
  | 'Workshop'
  | 'Social'
  | 'Seminar'
  | 'Campaign'
  | 'Conference'
  | 'Volunteering'
  | 'Other'

export type EventFeedData = {
    publicEvent?: PublicEvent
  id: string
  title: string
  type: EventType
  date: string
  endDate?: string | null
  startTime?: string | null
  clubId?: string
  registrationOpen?: boolean
  registrationDeadline?: string | null
  eligibility?: string
  isFree?: boolean
  memberFee?: string | number
  nonMemberFee?: string | number
  currency?: string
  imageUrl?: string | null
  location: string
  organizerName: string
  fee?: number | null
  capacity?: number | null
  seatsLeft?: number | null
  description?: string
  sourceUrl?: string | null
}

type EventFeedProps = {
  refreshVersion?: number
    filterable?: boolean
  events: EventFeedData[]
  onEventClick?: (id: string) => void
  limit?: number
  /** Shown when there are no events at all. */
  empty?: ReactNode
  sortOrder?: 'asc' | 'desc'
  isPast?: boolean
    accessToken?: string | null
}

const types: (EventType | 'All')[] = [
  'All', 'Competition', 'Performance', 'Talk', 'Workshop', 'Social',
  'Seminar', 'Campaign', 'Conference', 'Volunteering', 'Other',
]



function dayParts(value: string) {
  // The API stores a date-only value. Parse the calendar date directly to avoid
  // shifting it backward/forward in browsers with different timezones.
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month, day, 12))
  return { day, month: date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), weekday: date.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) }
}

export default function EventFeed({
  events,
  accessToken = null,
  refreshVersion = 0,
  onEventClick,
  limit = 5,
  empty = (
    <EmptyScene
      scene="excited"
      title="No events yet. That is okay!"
      text="The clubs are planning. New events show up here first."
    />
  ),
  sortOrder = 'asc',
  isPast = false,
  filterable = true,
}: EventFeedProps) {
  const [type, setType] = useState<EventType | 'All'>('All')
  const loadRegistrations = useCallback(
    (signal: AbortSignal) => accessToken
      ? getMyEventRegistrations(accessToken, { period: 'all' }, signal)
      : Promise.resolve([]),
    [accessToken],
  )
  const registrations = useEventAdminResource(
    JSON.stringify([accessToken, refreshVersion, 'feed-registrations']),
    loadRegistrations,
    { enabled: !!accessToken && !isPast && events.length > 0, pollIntervalMs: 30_000 },
  )
  const statuses = new Map(
    registrations.error || registrations.loading ? [] :
      registrations.data?.filter(r =>
        r.event.status !== 'CANCELLED' &&
        (r.status === 'CONFIRMED' || r.status === 'PENDING_PAYMENT'),
      ).map(r => [r.eventId, r.status] as const),
  )

  const availableTypes = types.filter((item) => item === 'All' || events.some((event) => event.type === item))

  const filteredEvents = events
    .filter(
  event =>
    !filterable ||
    type === 'All' ||
    event.type === type,
)
    .slice()
    .sort((a, b) => {
  const first =
    a.publicEvent?.startsAt ??
    `${a.date}T${a.startTime ?? '00:00'}`

  const second =
    b.publicEvent?.startsAt ??
    `${b.date}T${b.startTime ?? '00:00'}`

  const direction =
    sortOrder === 'asc' ? 1 : -1

  if (
    a.publicEvent?.startsAt &&
    b.publicEvent?.startsAt
  ) {
    return direction * (
      Date.parse(first) -
      Date.parse(second)
    )
  }

  return direction * (
    a.date.localeCompare(b.date) ||
    (a.startTime ?? '').localeCompare(
      b.startTime ?? '',
    )
  )
})
    .slice(0, limit)

  if (events.length === 0) return empty

  return (
    <div>
      {filterable && (
      <div className="no-scrollbar mb-6 flex gap-2 overflow-x-auto" role="group" aria-label="Filter events by type">
        {availableTypes.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={type === item}
            onClick={() => setType(item)}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
              type === item ? 'border-ink bg-ink text-paper' : 'border-ink/20 hover:border-ink'
            }`}
          >
            {item}
          </button>
        ))}
      </div>
)}
      {filteredEvents.length === 0 && (
        <EmptyScene
          scene="search"
          title="Looked everywhere, found nothing"
          text="No event matches this type. Try another one."
        >
          <button
            type="button"
            onClick={() => setType('All')}
            className="rounded-full border border-ink/20 px-5 py-2.5 text-sm font-semibold transition hover:border-ink"
          >
            Show all events
          </button>
        </EmptyScene>
      )}

      <ul className="divide-y divide-ink/15 border-y border-ink/15">
        {filteredEvents.map((event) => {
          const parts = dayParts(event.date)
          const hasCapacity =
  event.capacity != null &&
  event.capacity > 0

          const status = !isPast && event.publicEvent ? statuses.get(event.id) : undefined
          const availability = !isPast && event.registrationOpen
            ? event.publicEvent?.registrationState
            : undefined
const hasPrice =
  event.publicEvent !== undefined ||
  event.isFree != null ||
  event.fee != null ||
  event.nonMemberFee != null

const priceLabel = event.publicEvent
  ? eventFeeLabel(event.publicEvent)
  : event.isFree === true || event.fee === 0
    ? 'Free'
    : event.nonMemberFee != null
      ? formatEventFee(
          String(event.nonMemberFee),
        )
      : event.fee != null
        ? formatEventFee(String(event.fee))
        : null

const capacityLabel = event.publicEvent
  ? eventCapacityLabel(event.publicEvent)
  : event.registrationOpen === false
    ? 'No registration required'
    : hasCapacity
      ? event.seatsLeft == null
        ? `${event.capacity} seats`
        : `${event.seatsLeft} of ${event.capacity} left`
      : event.registrationOpen === true
        ? 'Unlimited seats'
        : 'Capacity unavailable'

const percentage =
  hasCapacity && event.seatsLeft != null
    ? Math.min(
        100,
        Math.max(
          0,
          (
            (event.capacity! - event.seatsLeft) /
            event.capacity!
          ) * 100,
        ),
      )
    : 0
          const sourceLink = !onEventClick && event.sourceUrl && /^https:\/\//i.test(event.sourceUrl)
          const cardClass = 'group grid w-full grid-cols-[4.5rem_1fr] items-center gap-x-5 gap-y-3 py-6 text-left transition hover:bg-card/70 sm:grid-cols-[6rem_8rem_1fr_auto] sm:px-3'
          const content = (
            <>
              <div className="text-center">
                {isPast && (
                  <p className="mb-1 font-mono text-xs font-semibold tracking-widest text-rose">
                    {event.date.slice(0, 4)}
                  </p>
                )}
                <p className="font-display text-5xl leading-none sm:text-6xl">{parts?.day ?? '\u2014'}</p>
                <p className="font-mono text-[11px] uppercase tracking-widest text-ink-2">
                  {parts
  ? `${parts.month} \u00B7 ${parts.weekday}`
  : 'Date TBA'}
                </p>
              </div>

              {event.imageUrl ? (
                <img src={event.imageUrl} alt="" loading="lazy" className="hidden aspect-[4/3] w-full rounded-2xl object-cover sm:block" />
              ) : (
                <div aria-hidden="true" className="hidden aspect-[4/3] w-full place-items-center rounded-2xl bg-lilac font-display text-3xl italic text-ink sm:grid">
                  CH
                </div>
              )}

              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Chip className={eventCategoryTone(event.type)}>{event.type}</Chip>
                  {status === 'CONFIRMED' && (
                    <Chip className="bg-mint text-[#16342a]"><CheckCircle2 size={12} /> Going</Chip>
                  )}
                  {status === 'PENDING_PAYMENT' && <Chip className="bg-butter">Payment pending</Chip>}
                  {!status && availability === 'FULL' && <Chip className="bg-ink/10">Full</Chip>}
                  {availability === 'OPEN' && hasCapacity && event.seatsLeft != null &&
                    event.seatsLeft > 0 && event.seatsLeft <= 10 && (
                      <Chip className="bg-rose-soft text-[#6e1630]">{event.seatsLeft} seats left</Chip>
                    )}
                </div>
                <h3 className="font-display text-3xl leading-tight group-hover:underline group-hover:decoration-rose group-hover:underline-offset-4">
                  {event.title}
                </h3>
<p className="mt-1 text-sm text-ink-2">
  {[
    event.location,
    event.startTime,
    event.organizerName,
  ]
    .filter(Boolean)
    .join(' · ')}
</p>
                {event.description && <p className="mt-2 line-clamp-2 text-sm text-ink-2">{event.description}</p>}
              </div>

              <div className="col-span-2 flex items-center justify-between gap-6 sm:col-span-1 sm:flex-col sm:items-end sm:gap-3">
                {!isPast && hasPrice ? (
                  <>
{event.publicEvent ? (
<EventPrice
  event={event.publicEvent}
  accessToken={accessToken}
  refreshVersion={refreshVersion}
/>
) : (
  <p className="font-display text-3xl">
    {priceLabel}
  </p>
)}
<div className="w-28">
 {hasCapacity &&
    event.seatsLeft != null &&
    event.registrationOpen !== false && (
      <div
        className="h-1.5 overflow-hidden rounded-full bg-ink/10"
        aria-label={
          event.seatsLeft == null
            ? 'Reservation statistics unavailable'
            : 'Registration capacity'
        }
      >
        <div
          className="h-full rounded-full bg-rose"
          style={{
            width: `${percentage}%`,
          }}
        />
      </div>
    )}

 <p
  className={`mt-1 text-right text-xs ${
    event.publicEvent?.registrationState === 'FULL'
      ? 'font-semibold text-rose'
      : event.publicEvent?.registrationState === 'FROZEN'
        ? 'font-semibold text-plum'
        : 'text-ink-2'
  }`}
>
  {capacityLabel}
</p>
</div>
                  </>
                ) : (
                  <span className="text-xs text-ink-2">{isPast && event.sourceUrl ? 'Official report ↗' : 'Event details'}</span>
                )}
              </div>
            </>
          )
          return (
            <li key={event.id}>
              {onEventClick ? (
                <button type="button" onClick={() => onEventClick(event.id)} className={cardClass}>{content}</button>
              ) : sourceLink ? (
                <a href={event.sourceUrl!} target="_blank" rel="noopener noreferrer" className={cardClass}>{content}</a>
              ) : (
                <div className={cardClass}>{content}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
