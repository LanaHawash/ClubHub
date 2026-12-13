import { useCallback, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, Users, Video } from 'lucide-react'
import { getPublicEvent } from '../api/events'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import type { EventRegistration } from '../api/eventRegistrations.types'
import { useStudentEventRegistrations } from '../hooks/useStudentEventRegistrations'
import { eventLocalDate, formatEventDate, formatEventTime } from '../utils/eventDates'
import { eventCategoryLabel, eventCategoryTone, organiserNames } from '../utils/eventPresentation'
import { studentEventPeriod } from '../utils/studentEventPresentation'
import { cx } from '../utils/uiStyles'
import { Btn, Chip, Eyebrow } from './FigmaUI'
import { Modal } from './PaymentUI'
import StudentEventRegistrationDetails from './StudentEventRegistrationDetails'

type Entry = {
  id: string
  title: string
  club: string
  past: boolean
  pending: boolean
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const tone = (e: Entry) => e.past ? 'bg-plum text-white' : e.pending
  ? 'border-2 border-dashed border-ink/50 bg-butter text-ink' : 'bg-rose text-ink'
const dot = (e: Entry) => e.past ? 'bg-plum' : e.pending
  ? 'border border-dashed border-ink bg-butter' : 'bg-rose'
const fmtDate = (startDate: string) => formatEventDate({ startsAt: null, startDate })

function groupEvents(registrations: EventRegistration[]) {
  const byDay = new Map<string, Entry[]>()
  for (const registration of registrations) {
    const { event, status, id } = registration
    const period = studentEventPeriod(registration)
    if (period === 'INACTIVE' || !event.startsAt) continue

    const start = new Date(event.startsAt)
    if (!Number.isFinite(start.getTime())) continue
    const key = eventLocalDate(start)
    const list = byDay.get(key) ?? []
    list.push({
      id,
      title: event.title,
      club: event.club.name,
      past: period === 'PAST',
      pending: status === 'PENDING_PAYMENT',
    })
    byDay.set(key, list)
  }
  return byDay
}

function CalendarEventPopup({ registration, accessToken, onClose, onChanged }: {
  registration: EventRegistration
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
    [CalendarDays, formatEventDate(schedule), 'Date'],
    [Clock, formatEventTime(schedule), 'Starts'],
    [MapPin, details?.location || (online ? 'Online' : null), 'Where'],
    [Users, details?.remainingSeats == null ? null : details.remainingSeats <= 0
      ? 'Full' : `${details.remainingSeats} seats left`, `Capacity ${details?.capacity}`],
  ] as const

  return (
    <Modal open wide={!past} onClose={onClose}>
      {image && <img src={image} alt="" className="-mx-6 -mt-6 mb-6 h-52 w-[calc(100%+3rem)] max-w-none rounded-t-3xl object-cover sm:-mx-8 sm:-mt-8 sm:w-[calc(100%+4rem)]" />}
      <div className="flex flex-wrap gap-2 pr-8">
        {past ? <Chip className="bg-lilac text-plum">Past</Chip> : (
          <>
            {details && <Chip className={eventCategoryTone(details.category)}>{eventCategoryLabel(details.category)}</Chip>}
            <Chip className="bg-paper-2">{details ? organiserNames(details) : event.club.name}</Chip>
            {online && <Chip className="bg-lilac text-plum"><Video size={12} /> Online</Chip>}
          </>
        )}
      </div>
      <h2 className="mt-3 break-words pr-8 font-display text-4xl leading-tight">{details?.title ?? event.title}</h2>
      {past && <p className="mt-2 text-ink-2">{details ? organiserNames(details) : event.club.name}</p>}
      {details?.description && <p className="mt-3 whitespace-pre-line break-words text-ink-2">{details.description}</p>}
      {loading && <p role="status" className="mt-3 text-sm text-ink-2">Loading event details…</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm text-ink-2">
          {error}{' '}
          <button type="button" className="font-semibold underline" onClick={refresh}>Retry</button>
        </p>
      )}
      <dl className={cx('mb-5 mt-6 grid grid-cols-2 text-sm', past ? 'gap-3' : 'gap-4 sm:grid-cols-4')}>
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
    </Modal>
  )
}

export default function StudentEventCalendar({ accessToken }: { accessToken: string }) {
  const { data, loading, error, refresh } = useStudentEventRegistrations(accessToken)
  const todayKey = eventLocalDate()
  const [month, setMonth] = useState(todayKey.slice(0, 7))
  const [day, setDay] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = data?.find(r => r.id === selectedId)
  const byDay = groupEvents(data ?? [])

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
  const monthCount = Array.from(byDay).reduce(
    (total, [key, entries]) => total + (key.startsWith(month) ? entries.length : 0), 0,
  )
  const move = (delta: number) => {
    const next = new Date(Date.UTC(year, monthIndex + delta, 1))
    setMonth(delta === 0 ? eventLocalDate().slice(0, 7) : next.toISOString().slice(0, 7))
    setDay(null)
  }

  return (
    <div className="overflow-hidden rounded-[2rem] border border-ink/10 bg-card shadow-[0_20px_50px_-30px_rgba(26,16,40,0.35)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 p-5">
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
          <Btn type="button" size="sm" v="ghost" onClick={() => move(0)}>Today</Btn>
          <button type="button" onClick={() => move(-1)} aria-label="Previous month" className="grid size-9 place-items-center rounded-full border border-ink/20 hover:bg-ink hover:text-paper">
            <ChevronLeft size={18} />
          </button>
          <button type="button" onClick={() => move(1)} aria-label="Next month" className="grid size-9 place-items-center rounded-full border border-ink/20 hover:bg-ink hover:text-paper">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="bg-rose-soft p-4 text-sm">
          {error} {data && 'Displayed information may be outdated.'}{' '}
          <button type="button" onClick={refresh} className="font-semibold underline">Try again</button>
        </p>
      )}
      <div className="grid grid-cols-7 gap-1.5 px-3 pt-3 sm:gap-2 sm:px-4 sm:pt-4">
        {WEEK.map(w => <p key={w} className="pb-1 text-center font-mono text-[10px] uppercase tracking-widest text-ink-2">{w}</p>)}
      </div>
      <div key={month} className="anim-pop grid grid-cols-7 gap-1.5 p-3 sm:gap-2 sm:p-4">
        {cells.map((n, i) => {
          const key = n ? `${month}-${String(n).padStart(2, '0')}` : ''
          const list = byDay.get(key) ?? []
          const has = list.length > 0
          return (
            <div
              key={i}
              className={cx(
                'relative min-h-16 rounded-2xl p-1.5 transition sm:min-h-28 sm:rounded-3xl sm:p-2',
                !n && 'bg-transparent',
                !!n && !has && 'bg-paper/60',
                has && (list.every(e => e.past) ? 'bg-lilac/30' : list.some(e => !e.pending) ? 'bg-rose-soft/70' : 'bg-butter/40'),
                day === key && has && 'ring-2 ring-ink',
              )}
            >
              {n && (
                <span aria-current={key === todayKey ? 'date' : undefined} className={cx(
                  'inline-grid size-7 place-items-center rounded-full text-sm font-semibold',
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
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setSelectedId(e.id)}
                        className={cx('block w-full truncate rounded-full px-2.5 py-1 text-left text-xs font-semibold transition hover:-translate-y-0.5 hover:shadow-md', tone(e))}
                      >
                        {e.title}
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
                    className="absolute inset-0 sm:hidden"
                  >
                    <span className="absolute bottom-1.5 left-1/2 flex w-full -translate-x-1/2 flex-wrap justify-center gap-0.5">
                      {list.map(e => <span key={e.id} className={cx('size-1.5 rounded-full', dot(e))} />)}
                    </span>
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>
      {day && byDay.has(day) && (
        <div className="anim-rise mx-3 mb-3 rounded-3xl bg-paper/70 p-5 sm:mx-4 sm:mb-4">
          <Eyebrow>{fmtDate(day)}</Eyebrow>
          <ul className="mt-3 space-y-2">
            {byDay.get(day)?.map(e => (
              <li key={e.id}>
                <button type="button" onClick={() => setSelectedId(e.id)} className="flex w-full items-center gap-3 rounded-full bg-card py-2.5 pl-4 pr-5 text-left hover:ring-2 hover:ring-rose">
                  <span className={cx('size-3 shrink-0 rounded-full', dot(e))} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{e.title}</span>
                    <span className="text-sm text-ink-2">{e.club}{e.pending && ' · Payment pending'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-ink/10 px-5 py-3 text-xs text-ink-2">
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-rose" /> Confirmed</span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-full border border-dashed border-ink bg-butter" /> Registered, payment pending</span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-plum" /> Past</span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-ink" /> Today</span>
      </div>
      {selected && (
        <CalendarEventPopup
          key={JSON.stringify([accessToken, selected.id, selected.generation])}
          registration={selected}
          accessToken={accessToken}
          onClose={() => setSelectedId(null)}
          onChanged={refresh}
        />
      )}
    </div>
  )
}
