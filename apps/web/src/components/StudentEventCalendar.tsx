import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Award, CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, Users, Video, X } from 'lucide-react'
import { getPublicEvent } from '../api/events'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import type { EventRegistration } from '../api/eventRegistrations.types'
import { useStudentEventRegistrations } from '../hooks/useStudentEventRegistrations'
import { eventLocalDate, formatEventDate, formatEventTime } from '../utils/eventDates'
import { eventCategoryLabel, eventCategoryTone, organiserNames } from '../utils/eventPresentation'
import { studentEventPeriod } from '../utils/studentEventPresentation'
import { cx } from '../utils/uiStyles'
import { Btn, Chip, Eyebrow } from './FigmaUI'
import { createPortal } from 'react-dom'
import StudentEventRegistrationDetails from './StudentEventRegistrationDetails'
import { useStudentCalendarActivity } from '../hooks/useStudentCalendarActivity.ts'
import {
  groupActivityEvents,
  type ActivityCalendarEntry,
} from '../utils/studentActivityCalendar.ts'

import type {
  StudentEventActivityItem,
  StudentEventActivityQuery,
} from '../api/studentEventActivity.types.ts'

import StudentActivityRegistrationHistory
  from './StudentActivityRegistrationHistory.tsx'

import {
  activityEndReasonLabel,
} from '../utils/studentActivityPresentation.ts'

import StudentActivityWithdrawalHistory
  from './StudentActivityWithdrawalHistory.tsx'

import StudentActivityEventRevisions
  from './StudentActivityEventRevisions.tsx'

  import StudentActivityAttendance
  from './StudentActivityAttendance.tsx'

import StudentActivityCertificate
  from './StudentActivityCertificate.tsx'

type CalendarCategory =
  NonNullable<StudentEventActivityQuery['category']>

const CALENDAR_CATEGORIES: CalendarCategory[] = [
  'WORKSHOP',
  'SEMINAR',
  'CAMPAIGN',
  'CONFERENCE',
  'SOCIAL',
  'VOLUNTEERING',
  'OTHER',
  'COMPETITION',
  'TALK',
  'PERFORMANCE',
]

type Entry = ActivityCalendarEntry

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const tone = (e: Entry) =>
  e.inactive
    ? 'border border-ink/20 bg-paper-2 text-ink-2'
    : e.certificateEligible
      ? 'bg-green-200 text-green-900'
      : e.past
        ? 'bg-plum text-white'
        : e.pending
          ? 'border-2 border-dashed border-ink/50 bg-butter text-ink'
          : 'bg-rose text-white'

const dot = (e: Entry) =>
  e.inactive
    ? 'border border-ink/30 bg-paper-2'
    : e.certificateEligible
      ? 'bg-green-500'
      : e.past
        ? 'bg-plum'
        : e.pending
          ? 'border border-dashed border-ink bg-butter'
          : 'bg-rose'
const fmtDate = (startDate: string) => formatEventDate({ startsAt: null, startDate })




// Native dialog stacking keeps Escape scoped to the topmost certificate or payment dialog.
function ActivityDialog({ label, wide, onClose, children }: {
  label: string
  wide?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <dialog ref={ref} aria-label={label}
      onCancel={event => {
        // React propagates cancel events from nested portals through this tree.
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-end justify-center overflow-hidden bg-transparent text-ink backdrop:bg-ink/60 backdrop:backdrop-blur-sm open:flex sm:items-center sm:p-6">
      <div className={cx(
        'anim-pop relative max-h-[92dvh] w-full min-w-0 overflow-y-auto overscroll-contain rounded-t-3xl bg-card p-4 shadow-2xl [overflow-wrap:anywhere] min-[380px]:p-6 sm:rounded-3xl sm:p-8',
        wide ? 'max-w-2xl' : 'max-w-lg',
      )}>
        <button type="button" aria-label="Close event details" onClick={onClose}
          className="absolute right-3 top-3 z-10 grid size-11 place-items-center rounded-full border border-ink/15 bg-paper-2 hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-plum">
          <X size={18} aria-hidden="true" />
        </button>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}

const registrationLabels = {
  CONFIRMED: 'Confirmed',
  PENDING_PAYMENT: 'Payment pending',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
}

function eventDateRange(event: Pick<StudentEventActivityItem['event'], 'startsAt' | 'startDate' | 'endsAt' | 'endDate'>) {
  const start = formatEventDate(event)
  const end = event.endsAt || event.endDate
    ? formatEventDate({ startsAt: event.endsAt, startDate: event.endDate })
    : null
  return end && end !== start ? start + ' – ' + end : start
}

function CalendarEventPopup({
  registration,
  activity,
  accessToken,
  onClose,
  onChanged,
}: {
  registration: EventRegistration
  activity: StudentEventActivityItem
  accessToken: string
  onClose: () => void
  onChanged: () => void
}) {
  const { event, eventId } = registration
  const loadDetails = useCallback(async (signal: AbortSignal) => {
    const result = await getPublicEvent(eventId, signal)
    if (result.id !== eventId || result.clubId !== event.club.id) {
      throw new Error('Event details have changed.')
    }
    return result
  }, [eventId, event.club.id])

  const { data: details, loading, error, refresh } = useEventAdminResource(
    JSON.stringify([eventId, event.club.id, event.startsAt]),
    loadDetails,
    { pollIntervalMs: 30_000 },
  )

  const past = studentEventPeriod(registration) === 'PAST'
  const schedule = details ?? { startsAt: event.startsAt, startDate: null }
  const image = details ? details.imageUrl : event.imageUrl
  const online = (details ?? event).deliveryMode === 'ONLINE'
  const facts = [
    [CalendarDays, eventDateRange(details ?? activity.event), 'Date'],
    [Clock, formatEventTime(schedule), 'Starts'],
    [MapPin, details?.location || (online ? 'Online' : null), 'Where'],
    [Users, details?.remainingSeats == null ? null : details.remainingSeats <= 0
      ? 'Full' : `${details.remainingSeats} seats left`, `Capacity ${details?.capacity}`],
  ] as const

  return (
    <ActivityDialog label={details?.title ?? event.title} wide={!past} onClose={onClose}>
      {image && <img src={image} alt="" className="-mx-4 -mt-4 mb-5 h-40 w-[calc(100%+2rem)] min-[380px]:-mx-6 min-[380px]:-mt-6 min-[380px]:w-[calc(100%+3rem)] sm:h-52 max-w-none rounded-t-3xl object-cover sm:-mx-8 sm:-mt-8 sm:w-[calc(100%+4rem)]" />}
      <div className="flex flex-wrap gap-2 pr-11">
        {past ? <Chip className="bg-lilac text-plum">Past</Chip> : (
          <>
            {details && <Chip className={eventCategoryTone(details.category)}>{eventCategoryLabel(details.category)}</Chip>}
            <Chip className="max-w-full bg-paper-2">{details ? organiserNames(details) : event.club.name}</Chip>
            <Chip className={registration.status === 'PENDING_PAYMENT' ? 'bg-butter' : 'bg-mint'}>
              {registrationLabels[registration.status]}
            </Chip>
            {online && <Chip className="bg-lilac text-plum"><Video size={12} /> Online</Chip>}
          </>
        )}
      </div>
      <h2 className="mt-3 font-display text-3xl leading-tight sm:text-4xl">{details?.title ?? event.title}</h2>
      {past && <p className="mt-2 text-ink-2">{details ? organiserNames(details) : event.club.name}</p>}
      {details?.description && <p className="mt-3 whitespace-pre-line break-words text-ink-2">{details.description}</p>}
      {loading && <p role="status" className="mt-3 text-sm text-ink-2">Loading event details…</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm text-ink-2">
          {error}{' '}
          <button type="button" className="font-semibold underline" onClick={refresh}>Retry</button>
        </p>
      )}
      <dl className={cx('mb-5 mt-5 grid grid-cols-2 text-sm', past ? 'gap-3' : 'gap-4 sm:grid-cols-4')}>
        {facts.map(([Icon, value, label]) => value && (
          <div key={label} className="min-w-0 rounded-2xl bg-paper p-3">
            <Icon size={16} className="mb-2 text-rose" />
            <dd className="break-words font-semibold leading-tight">{value}</dd>
            <dt className="text-xs text-ink-2">{label}</dt>
          </div>
        ))}
      </dl>
      <StudentEventRegistrationDetails
        accessToken={accessToken}
        registrationId={registration.id}
        onChanged={onChanged}
      />

      <div className="mt-6 border-t border-ink/10 pt-5">
        <Eyebrow>Activity history</Eyebrow>
        <StudentActivityAttendance item={activity} />
        <StudentActivityCertificate accessToken={accessToken} item={activity} />
        <StudentActivityRegistrationHistory item={activity} />
        <StudentActivityWithdrawalHistory item={activity} />
        <StudentActivityEventRevisions item={activity} />
      </div>
    </ActivityDialog>
  )
}

function HistoricalActivityPopup({
  accessToken,
  item,
  onClose,
}: {
  accessToken: string
  item: StudentEventActivityItem
  onClose: () => void
}) {
  const { event, registration } = item
const endReason = activityEndReasonLabel(
  registration.endReason,
)
  const inactive =
    event.status === 'CANCELLED' ||
    registration.status === 'CANCELLED' ||
    registration.status === 'EXPIRED'

  const participationLabel =
    registration.participationType === 'ORGANIZER'
      ? 'Organizer'
      : 'Attendee'

  return (
    <ActivityDialog label={event.title} onClose={onClose}>
      <div className="flex flex-wrap gap-2 pr-11">
        <Chip className={eventCategoryTone(event.category)}>
          {eventCategoryLabel(event.category)}
        </Chip>

        <Chip className="bg-paper-2">
          {participationLabel}
        </Chip>

        <Chip
          className={
            inactive
              ? 'bg-paper-2 text-ink-2'
              : 'bg-lilac text-plum'
          }
        >
          {event.status === 'CANCELLED'
            ? 'Event cancelled'
            : registrationLabels[registration.status]}
        </Chip>
      </div>

      <h2 className="mt-3 font-display text-3xl leading-tight sm:text-4xl">
        {event.title}
      </h2>

      <p className="mt-2 text-ink-2">
        {event.primaryClub.name}
      </p>

      <dl className="mb-5 mt-5 grid grid-cols-2 gap-3 text-sm">
        <div className="min-w-0 rounded-2xl bg-paper p-3">
          <CalendarDays
            size={16}
            className="mb-2 text-rose"
          />

          <dd className="break-words font-semibold">
            {eventDateRange(event)}
          </dd>

          <dt className="text-xs text-ink-2">
            Event date
          </dt>
        </div>

        <div className="min-w-0 rounded-2xl bg-paper p-3">
          <Clock
            size={16}
            className="mb-2 text-rose"
          />

          <dd className="break-words font-semibold">
            {formatEventTime(event)}
          </dd>

          <dt className="text-xs text-ink-2">
            Starts
          </dt>
        </div>

        <div className="min-w-0 rounded-2xl bg-paper p-3">
          <Users
            size={16}
            className="mb-2 text-rose"
          />

          <dd className="font-semibold">
            {participationLabel}
          </dd>

          <dt className="text-xs text-ink-2">
            Participation
          </dt>
        </div>

        <div className="min-w-0 rounded-2xl bg-paper p-3">
          <MapPin
            size={16}
            className="mb-2 text-rose"
          />

          <dd className="font-semibold">
            {event.deliveryMode === 'ONLINE'
              ? 'Online'
              : event.deliveryMode === 'IN_PERSON'
                ? 'In person'
                : 'Not specified'}
          </dd>

          <dt className="text-xs text-ink-2">
            Delivery mode
          </dt>
        </div>
      </dl>

      <div className="rounded-3xl border border-ink/10 bg-paper p-4 sm:p-5">
        <Eyebrow>Registration record</Eyebrow>

        <p className="mt-2 font-semibold">
          {registrationLabels[registration.status]}
        </p>

        <p className="mt-1 text-sm text-ink-2">
          Registered on{' '}
          {formatEventDate({
            startsAt: registration.registeredAt,
            startDate: null,
          })}
        </p>

        {endReason && (
  <p className="mt-2 text-sm text-ink-2">
    <span className="font-semibold text-ink">
      Reason:
    </span>{' '}
    {endReason}
  </p>
)}
      </div>
<StudentActivityRegistrationHistory item={item} />
<StudentActivityAttendance item={item} />
<StudentActivityCertificate
  accessToken={accessToken}
  item={item}
/>
<StudentActivityWithdrawalHistory item={item} />
<StudentActivityEventRevisions item={item} />
      <div className="mt-5 flex justify-end">
        <Btn type="button" onClick={onClose}>
          Close
        </Btn>
      </div>
    </ActivityDialog>
  )
}

export default function StudentEventCalendar({ accessToken }: { accessToken: string }) {
const todayKey = eventLocalDate()

const [month, setMonth] = useState(todayKey.slice(0, 7))
const [day, setDay] = useState<string | null>(null)
const [selectedId, setSelectedId] = useState<string | null>(null)

const [now, setNow] = useState(() => Date.now())
const [category, setCategory] =
  useState<CalendarCategory | ''>('')

useEffect(() => {
  const timer = window.setInterval(() => {
    setNow(Date.now())
  }, 30_000)

  return () => {
    window.clearInterval(timer)
  }
}, [])

const monthStart = `${month}-01`

const monthEnd = new Date(
  Date.UTC(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0,
  ),
).toISOString().slice(0, 10)

const { data, loading, error, refresh } =
  useStudentCalendarActivity(accessToken, {
    from: monthStart,
    to: monthEnd,
    category: category || undefined,
  })

const {
  data: registrations,
  refresh: refreshRegistrations,
} = useStudentEventRegistrations(accessToken)

const selectedActivity = data?.items.find(
  item => item.event.id === selectedId,
)

const selected = registrations?.find(
  registration =>
    registration.id === selectedActivity?.registration.id &&
    registration.generation === selectedActivity.registration.generation,
)

const showRegistrationPopup =
  Boolean(selected) &&
  Boolean(selectedActivity) &&
  selectedActivity?.event.status === 'PUBLISHED' &&
  (
    selectedActivity.registration.status === 'CONFIRMED' ||
    selectedActivity.registration.status === 'PENDING_PAYMENT'
  ) &&
  (
    !selectedActivity.event.effectiveEndAt ||
    new Date(
      selectedActivity.event.effectiveEndAt,
    ).getTime() > now
  )

const byDay = groupActivityEvents(
  data?.items ?? [],
  month,
)

function refreshCalendar() {
  refresh()
  refreshRegistrations()
}

  // Use UTC for arithmetic on calendar dates already converted to Hebron time.
  const first = new Date(`${month}-01T00:00:00Z`)
  const year = first.getUTCFullYear()
  const monthIndex = first.getUTCMonth()
  const offset = (first.getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  const cells = Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, i) => {
    const n = i - offset + 1
    return n < 1 || n > count ? null : n
  })
 const monthCount = new Set(
  Array.from(byDay.values())
    .flat()
    .map(entry => entry.id),
).size
const move = (delta: number) => {
  const next = new Date(
    Date.UTC(year, monthIndex + delta, 1),
  )

  setMonth(
    delta === 0
      ? eventLocalDate().slice(0, 7)
      : next.toISOString().slice(0, 7),
  )

  setDay(null)
  setSelectedId(null)
}

  return (
    <div className="min-w-0 overflow-hidden rounded-[2rem] border border-ink/10 bg-card shadow-[0_20px_50px_-30px_rgba(18,26,46,0.35)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 p-4 sm:p-5">
        <div aria-live="polite">
          <h3 className="font-display text-4xl leading-none">
            {first.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}{' '}
            <span className="text-ink-2">{year}</span>
          </h3>
          <p className="mt-1 text-sm text-ink-2">
            {loading ? 'Loading events…' : data && (monthCount === 0
              ? 'No events this month'
              : `${monthCount} event${monthCount > 1 ? 's' : ''} this month`)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Btn type="button" size="sm" v="ghost" className="min-h-11 sm:min-h-9" onClick={() => move(0)}>Today</Btn>
          <button type="button" onClick={() => move(-1)} aria-label="Previous month" className="grid size-11 place-items-center sm:size-9 rounded-full border border-ink/20 hover:bg-ink hover:text-paper">
            <ChevronLeft size={18} />
          </button>
          <button type="button" onClick={() => move(1)} aria-label="Next month" className="grid size-11 place-items-center sm:size-9 rounded-full border border-ink/20 hover:bg-ink hover:text-paper">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-ink/10 bg-paper/60 px-4 py-3 sm:gap-3 sm:px-5">
        <label
          htmlFor="student-calendar-category"
          className="text-sm font-semibold text-ink-2"
        >
          Event category
        </label>

        <select
          id="student-calendar-category"
          value={category}
          onChange={event => {
            const value = event.target.value

            if (value === '') {
              setCategory('')
            } else {
              const selected = CALENDAR_CATEGORIES.find(
                option => option === value,
              )

              if (selected) {
                setCategory(selected)
              }
            }

            setSelectedId(null)
          }}
          className="min-h-11 w-full min-w-0 rounded-full border border-ink/20 bg-card px-4 py-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-plum sm:w-auto"
        >
          <option value="">All categories</option>

          {CALENDAR_CATEGORIES.map(option => (
            <option key={option} value={option}>
              {eventCategoryLabel(option)}
            </option>
          ))}
        </select>

        {category && (
          <button
            type="button"
            onClick={() => {
              setCategory('')
              setSelectedId(null)
            }}
            className="text-sm font-semibold text-ink-2 underline underline-offset-4 hover:text-ink"
          >
            Clear filter
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="bg-rose-soft p-4 text-sm">
          {error} {data && 'Displayed information may be outdated.'}{' '}
          <button type="button" onClick={refresh} className="font-semibold underline">Try again</button>
        </p>
      )}
      <div className="grid grid-cols-7 gap-1 px-2 pt-3 min-[380px]:gap-1.5 min-[380px]:px-3 sm:gap-2 sm:px-4 sm:pt-4">
        {WEEK.map(w => <p key={w} className="pb-1 text-center font-mono text-[10px] uppercase tracking-widest text-ink-2">{w}</p>)}
      </div>
      <div key={month} className="anim-pop grid grid-cols-7 gap-1 px-2 py-3 min-[380px]:gap-1.5 min-[380px]:px-3 sm:gap-2 sm:p-4">
        {cells.map((n, i) => {
          const key = n ? `${month}-${String(n).padStart(2, '0')}` : ''
          const list = byDay.get(key) ?? []
          const has = list.length > 0
          // Show one dot per state, including eligibility even on crowded days.
          const indicators = [...new Set(list.map(dot))]
          return (
            <div
              key={i}
              className={cx(
                'relative min-h-16 min-w-0 rounded-2xl pt-1.5 text-center transition sm:text-left sm:min-h-28 sm:rounded-3xl sm:p-2',
                !n && 'bg-transparent',
                !!n && !has && 'bg-paper/60',
has && (
  list.every(e => e.inactive)
    ? 'bg-paper-2'
    : list.every(e => e.past)
      ? 'bg-lilac/30'
      : list.some(e => !e.pending && !e.inactive && !e.past)
        ? 'bg-rose-soft/70'
        : list.some(e => e.pending && !e.inactive && !e.past)
          ? 'bg-butter/40'
          : 'bg-paper/60'
            ),
             day === key && has && 'ring-2 ring-ink',
              )}
            >
              {n && (
                <span aria-current={key === todayKey ? 'date' : undefined} className={cx(
                  'inline-grid size-6 place-items-center rounded-full text-sm min-[380px]:size-7 font-semibold',
                  key === todayKey && 'bg-ink text-paper',
                  has && key !== todayKey && 'font-bold',
                )}>
                  {n}
                </span>
              )}
              {has && (
                <>
                  <div className="mt-1 hidden space-y-1 sm:block">
                    {list.slice(0, 2).map(e => (
                      <button key={e.id} type="button" title={e.title} onClick={() => setSelectedId(e.id)}
                        className={cx(
                          'flex w-full min-w-0 items-center gap-1 rounded-full px-1.5 py-1 text-left text-xs font-semibold transition hover:-translate-y-0.5 hover:shadow-md lg:gap-1.5 lg:px-2.5',
                          tone(e),
                        )}>
                        {e.certificateEligible && (
                          <Award size={14} className="shrink-0" aria-label="Eligible for certificate" />
                        )}
                        <span className="min-w-0 truncate">{e.title}</span>
                      </button>
                    ))}
                    {list.length > 2 && (
                      <button type="button" onClick={() => setDay(key)} className="px-1 text-xs font-semibold text-ink-2 underline">
                        +{list.length - 2} more
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => list.length === 1 ? setSelectedId(list[0].id) : setDay(key)}
                    aria-label={`${list.length} event${list.length > 1 ? 's' : ''} on ${fmtDate(key)}`}
                    className="absolute inset-0 rounded-2xl focus-visible:outline-2 sm:hidden"
                  >
                    <span className="absolute inset-x-0 bottom-1.5 flex flex-wrap items-center justify-center gap-0.5">
                      {indicators.map(color => <span key={color} className={cx('size-1.5 rounded-full', color)} />)}
                      {list.length > indicators.length && <span aria-hidden="true" className="text-xs font-bold leading-none">+</span>}
                    </span>
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>
      {day && byDay.has(day) && (
        <div className="anim-rise mx-2 mb-3 rounded-3xl bg-paper/70 p-3 sm:mx-4 sm:mb-4 sm:p-5">
          <Eyebrow>{fmtDate(day)}</Eyebrow>
          <ul className="mt-3 space-y-2">
            {byDay.get(day)?.map(e => (
              <li key={e.id}>
                <button type="button" onClick={() => setSelectedId(e.id)}
                  className={cx('flex w-full items-center gap-3 rounded-3xl px-4 py-2.5 text-left hover:ring-2 hover:ring-rose', tone(e))}>
                  {e.certificateEligible && <Award size={20} className="shrink-0" aria-label="Eligible for certificate" />}
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <span className="block font-semibold">{e.title}</span>
                    <span className="text-sm">{e.club}{e.pending && ' · Payment pending'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-ink/10 px-5 py-3 text-xs text-ink-2">
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-rose" /> Upcoming confirmed</span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-plum" /> Past</span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-full border border-dashed border-ink bg-butter" /> Payment pending</span>
        <span className="flex items-center gap-2">
          <span className="grid size-5 place-items-center rounded-full bg-green-200 text-green-900">
            <Award size={13} aria-hidden="true" />
          </span>
          Certificate eligible
        </span>
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full border border-ink/30 bg-paper-2" /> Cancelled or expired
        </span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-ink" /> Today</span>
      </div>
  {selectedActivity && (
  showRegistrationPopup && selected ? (
    <CalendarEventPopup
      key={`calendar:${selected.id}:${selected.generation}`}
      registration={selected}
      activity={selectedActivity}
      accessToken={accessToken}
      onClose={() => setSelectedId(null)}
      onChanged={refreshCalendar}
    />
  ) : (
    <HistoricalActivityPopup
      key={`history:${selectedActivity.event.id}:${selectedActivity.registration.generation}`}
       accessToken={accessToken}
      item={selectedActivity}
      onClose={() => setSelectedId(null)}
    />
  )
)}
    </div>
  )
}
